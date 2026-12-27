const GRAVITY_N_PER_KG = 9.80665;
// CII source coordinates are rounded to 0.01 mm on each global axis.
const LENGTH_TOLERANCE_MM = 0.02;
const WEIGHT_TOLERANCE_KG = 0.000001;
const upper = value => String(value ?? '').trim().toUpperCase();
const number = value => (typeof value === 'number' ||
  typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value)) ? Number(value) : null;
const xyz = n => n ? [n.x, n.y, n.z] : [];
const distance = (a, b) => a.length === 3 && b.length === 3
  ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : NaN;
function graphPoint(anchor) {
  const point = anchor?.point ?? anchor?.coords;
  return Array.isArray(point) ? point : xyz(point);
}
const review = message => ({ type: 'PIPE', meta: { sourceRigidReview: message } });

function isLegacyCiiRigid(component) {
  const raw = component?.rawAttributes;
  return raw?.SOURCE === 'cii-to-uxml' && upper(raw['CII-ELEMENT-TYPE']) === 'RIGID' &&
    upper(component.normalizedType ?? component.type) === 'UNKNOWN' &&
    (!component.type || upper(component.type) === 'UNKNOWN');
}

// Preserve the explicit CII body, including reported zero mass. Neither the
// surrounding pipe section nor a neighboring catalogue row defines its mass.
export function interpretCiiRigidSegment(graph, component, source, actualLengthMm, meta = {}) {
  if (!isLegacyCiiRigid(component)) return null;
  const raw = component.rawAttributes;
  const owned = graph.segments.filter(seg => seg.componentId === component.id);
  if (owned.length !== 1 || owned[0] !== source || component.segmentIds?.length !== 1 ||
      component.segmentIds[0] !== source.id || upper(source.type) !== 'RIGID_AXIS' ||
      number(raw['CII-RIGID-TYPE']) !== 0 || raw.RIGID === false) {
    return review('CII rigid type or segment ownership needs review. Screening uses the current piece definition.');
  }
  const lengthMm = number(raw.LENGTH);
  if (upper(graph.units?.length) !== 'MM' || upper(graph.units?.coordinates) !== 'MM' ||
      !(lengthMm > 0) || !Number.isFinite(actualLengthMm) ||
      Math.abs(actualLengthMm - lengthMm) > LENGTH_TOLERANCE_MM) {
    return review('CII rigid source length and model endpoints need review. Screening uses the current piece definition.');
  }
  const weightN = number(raw['CII-RIGID-WEIGHT-N']);
  const massKg = weightN / GRAVITY_N_PER_KG;
  const weightKg = number(raw.WEIGHT);
  if (weightN === null || weightN < 0 ||
      (raw.WEIGHT != null && (weightKg === null || weightKg < 0 ||
        upper(graph.units?.weight) !== 'KG' || Math.abs(weightKg - massKg) > WEIGHT_TOLERANCE_KG)) ||
      (meta.massKg != null && (!Number.isFinite(meta.massKg) ||
        Math.abs(meta.massKg - massKg) > WEIGHT_TOLERANCE_KG)) ||
      meta.massKgPerM != null || meta.rigid === false) {
    return review('CII rigid weight needs review. Screening uses the current piece definition.');
  }
  const manualMass=meta.massSource==='manual' && meta.massKg!=null;
  return { type: 'RIGID', meta: { rigid: true, massKg:manualMass?meta.massKg:massKg,
    ...(manualMass ? {massSource:'manual',massBasis:'manual installed weight'} :
      {massSource:'source',massSourceRow:component.id,massBasis:'CII_RIGID_WEIGHT_N'}) } };
}

const rigidFields=['customRigidName','massKg','weightKg','massSource','massBasis','massSourceRow','faceToFaceMm','installedLengthSource'];

export function withoutSourceRigidEdits(seg) {
  const meta={...seg.meta};
  for (const key of rigidFields) delete meta[key];
  return {...seg,meta};
}

export function collectSourceRigidEdit(pairs) {
  const edits=pairs.filter(([a,b])=>a.type==='RIGID' && b.type==='RIGID' && rigidFields.some(key=>a.meta?.[key]!==b.meta?.[key]));
  if (!edits.length) return null;
  if (pairs.length!==1) return {invalid:true};
  const [[a,b]]=edits, before=a.meta??{}, after=b.meta??{};
  const oldMass=before.massKg??before.weightKg, mass=after.massKg??after.weightKg;
  if (mass!==oldMass && (!Number.isFinite(mass) || mass<0 || after.massSource!=='manual')) return {invalid:true};
  if (after.faceToFaceMm!==before.faceToFaceMm && (!(after.faceToFaceMm>0) || after.installedLengthSource!=='manual')) return {invalid:true};
  return {kind:'rigid', ...(before.customRigidName!==after.customRigidName?{name:after.customRigidName??null}:{}),
    ...(oldMass!==mass?{mass}:{}), ...(before.faceToFaceMm!==after.faceToFaceMm?{length:after.faceToFaceMm}:{})};
}

export function applySourceRigidEdit(component,edit) {
  const legacy=isLegacyCiiRigid(component);
  component.rawAttributes??={};
  for (const attrs of [component.rawAttributes,component.derived?.engineeringAttributes].filter(Boolean)) {
    if (Object.hasOwn(edit,'name')) {
      if (edit.name) attrs['PIPETOOLS-CUSTOM-RIGID-NAME']=edit.name;
      else delete attrs['PIPETOOLS-CUSTOM-RIGID-NAME'];
    }
    if (Object.hasOwn(edit,'mass')) {
      attrs['PIPETOOLS-COMPONENT-MASS-KG']=edit.mass;
      attrs['PIPETOOLS-MANUAL-MASS']='true';
      if (legacy) {
        attrs['CII-RIGID-WEIGHT-N']=edit.mass*GRAVITY_N_PER_KG;
        if (Object.hasOwn(attrs,'WEIGHT')) attrs.WEIGHT=edit.mass;
      }
    }
    if (Object.hasOwn(edit,'length')) {
      attrs['PIPETOOLS-INSTALLED-LENGTH-MM']=edit.length;
      attrs['PIPETOOLS-MANUAL-LENGTH']='true';
      if (legacy || Object.hasOwn(attrs,'LENGTH')) attrs.LENGTH=edit.length;
    }
  }
  if (Object.hasOwn(edit,'mass') && component.derived?.dimensions?.weightKg!=null) component.derived.dimensions.weightKg=edit.mass;
}

/** Projects unchanged legacy projects to their physical source basis without editing their saved sketch. */
export function resolveIsoSourceRigids(doc) {
  const segments = doc?.segments ?? [];
  const map = doc?.sourceMap, graph = map?.graph;
  if (!Array.isArray(graph?.components) || !Array.isArray(graph.anchors) ||
      !Array.isArray(graph.segments) || !Array.isArray(map.segments)) return segments;
  const components = new Map(graph.components.filter(isLegacyCiiRigid).map(c => [c.id, c]));
  if (!components.size) return segments;
  const nodes = new Map(doc.nodes.map(node => [node.id, node]));
  const anchors = new Map(graph.anchors.map(anchor => [anchor.id, anchor]));
  const sources = new Map(graph.segments.map(seg => [seg.id, seg]));
  const original = new Map(map.segments.map(seg => [seg.id, seg]));
  return segments.map(segment => {
    const meta = segment.meta ?? {};
    const component = components.get(meta.sourceComponentId);
    if (!component || segment.type !== 'PIPE' || meta.sourcePipeReplacement) return segment;
    const source = sources.get(meta.sourceSegmentId), baseline = original.get(segment.id);
    const a = xyz(nodes.get(segment.startNodeId)), b = xyz(nodes.get(segment.endNodeId));
    const endpointsMatch = source && baseline?.type === 'PIPE' &&
      map.anchors?.[source.startAnchorId] === segment.startNodeId &&
      map.anchors?.[source.endAnchorId] === segment.endNodeId &&
      baseline.startNodeId === segment.startNodeId && baseline.endNodeId === segment.endNodeId &&
      baseline.meta?.sourceSegmentId === source.id && baseline.meta?.sourceComponentId === component.id &&
      baseline.diameter === segment.diameter && baseline.thickness === segment.thickness &&
      distance(a, graphPoint(anchors.get(source.startAnchorId))) <= LENGTH_TOLERANCE_MM &&
      distance(b, graphPoint(anchors.get(source.endAnchorId))) <= LENGTH_TOLERANCE_MM;
    const result = endpointsMatch
      ? interpretCiiRigidSegment(graph, component, source, distance(a, b), meta)
      : review('CII rigid source geometry and model edits need review. Screening uses the current piece definition.');
    return { ...segment, type: result.type, meta: { ...meta, ...result.meta } };
  });
}

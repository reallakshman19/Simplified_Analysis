// Defaults match the bundled WT01 profile after Python's legacy-key conversion.
export const pdfPaperSizes = {
  A3:[16.5,11.7], A2:[23.39,16.54], 'ANSI B':[17,11]
};

const number = (label, value, min, max, step='any') => ({label,value,min,max,step});
const select = (label, value, options) => ({label,value,options});
const toggle = (label, value) => ({label,value});
const factor = (label, value) => number(label,value,.25,5);
const point = (label, value, min=1, max=36) => number(label+' (pt)',value,min,max);

export const pdfQuickFields = [
  'quadrant','text.scale','symbols.restraint_scale','symbols.fitting_scale',
  'symbols.pipe_lw_scale','dims.arrow_size','solver.allow_multipage_split','solver.max_sheets'
];
export const pdfFieldGroups = {
  Text:{
    'text.callout_pt':point('Fitting callout',7),
    'text.support_pt':point('Support label',6.9),
    'text.endpoint_pt':point('Endpoint label',6.7),
    'text.header_pt':point('Sheet title',11.8),
    'text.subheader_pt':point('Sheet subtitle',7.9),
    'text.north_arrow_pt':point('North arrow text',9.3),
    'text.north_triad_pt':point('Axis labels',7.2),
    'text.panel_header_pt':point('Sheet panel heading',8.4),
    'text.panel_body_pt':point('Sheet panel text',6.7),
    'text.title_block_pt':point('Title block text',6.3),
    'text.box_pad_pt':point('Callout padding',2.97,0,24)
  },
  Dimensions:{
    'dims.arrow_style':select('Arrow style','<|-|>',{'<|-|>':'Filled arrows','<->':'Open arrows','|-|':'Ticks'}),
    'dims.tick_len_pt':point('Tick length',4.25),
    'dims.tick_lw':point('Tick line width',1.15,.1,6),
    'dims.overall_font_pt':point('Overall length text',7.4),
    'dims.chain_font_pt':point('Chain length text',6.7),
    'dims.overall_lw':point('Overall line width',1.05,.1,6),
    'dims.chain_lw':point('Chain line width',.82,.1,6),
    'dims.witness_lw':point('Witness line width',.68,.1,6),
    'dims.base_offset_pt':point('First dimension offset',22.44,0,144),
    'dims.tier_step_pt':point('Dimension tier spacing',17.68,1,144),
    'dims.min_chain_span_pt':point('Minimum chain span',42,1,216)
  },
  Symbols:{
    'symbols.base_pt':point('Base symbol size',10.99,2,72),
    'symbols.restraint_lw_scale':number('Support line width (×, 0 = auto)',0,0,8)
  },
  'Drawing layout':{
    'solver.max_r1_iters':number('Label adjustment passes',2,0,2,1),
    'solver.max_stretch':number('Maximum view stretch (×)',3.2,1,6),
    'solver.min_compress':number('Minimum compression scale (×)',.42,.1,1),
    'solver.allow_r2_stretch':toggle('Adjust geometry spacing to clear clashes',true),
    'solver.allow_r3_balloons':toggle('Use numbered callouts when space is tight',true)
  }
};

export const pdfFields = {
  quadrant:select('Isometric view','SE',{SE:'SE',SW:'SW',NW:'NW',NE:'NE'}),
  'text.scale':factor('Text scale (×)',2),
  'symbols.restraint_scale':factor('Support symbol scale (×)',3),
  'symbols.fitting_scale':factor('Fitting symbol scale (×)',1),
  'symbols.pipe_lw_scale':factor('Pipe line width (×)',1),
  'dims.arrow_size':point('Dimension arrow size',12),
  'solver.allow_multipage_split':toggle('Split across sheets to clear clashes',true),
  'solver.max_sheets':number('Maximum sheets',10,1,30,1),
  ...Object.assign({},...Object.values(pdfFieldGroups))
};

export const pdfSheetBounds = {width:[16,48],height:[10,36]};
const inRange = (value,min,max) => Number.isFinite(value) && value>=min && value<=max;

export function pdfSettingsOverrides(values) {
  const {width,height} = values;
  if (!inRange(width,...pdfSheetBounds.width) || !inRange(height,...pdfSheetBounds.height) || width<=height) {
    throw new Error('Enter a landscape sheet with width greater than height.');
  }
  const patch = {};
  if (width!==pdfPaperSizes.A3[0] || height!==pdfPaperSizes.A3[1]) patch.sheet_size_in = [width,height];
  for (const [key,field] of Object.entries(pdfFields)) {
    const value = values[key] ?? field.value;
    const valid = field.options ? Object.hasOwn(field.options,value)
      : typeof field.value==='boolean' ? typeof value==='boolean'
      : inRange(value,field.min,field.max) && (field.step!==1 || Number.isInteger(value));
    if (!valid) throw new Error('Check '+field.label+'.');
    if (value===field.value) continue;
    const [group,name] = key.split('.');
    if (name) (patch[group] ??= {})[name] = value;
    else patch[group] = value;
  }
  return patch;
}

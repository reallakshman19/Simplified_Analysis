export const engineeringStyle=`
dialog.iso-engineering{width:98vw;height:96dvh;max-width:none;max-height:none;box-sizing:border-box;padding:14px;background:#101e30;color:#edf6ff;border:1px solid #47617d;border-radius:12px;font:14px/1.45 system-ui}
.iso-engineering[open]{display:flex;flex-direction:column;gap:10px}
.iso-engineering::backdrop{background:#030913cc}
.iso-engineering :is(header,nav,footer,.et-tools,.et-actions){display:flex;align-items:center;gap:6px;flex-wrap:wrap;position:static;background:none;height:auto;padding:0}
.iso-engineering header strong{font-size:19px;margin-right:auto}
.iso-engineering :is(input,button,textarea,select){min-width:0;color:inherit;font:inherit;background:#152942;border:1px solid #3a526c;border-radius:6px;padding:7px 10px;max-width:100%}
.iso-engineering button,.iso-engineering summary{cursor:pointer}
.iso-engineering .primary,.iso-engineering button:hover{background:#44c6fa;color:#08182a}
.iso-engineering .warn,.iso-engineering output{color:#ffd18e}
.iso-engineering small{color:#b3c8dc;overflow-wrap:anywhere}
.iso-engineering main{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,33%);gap:12px;flex:1;min-height:0;padding:0}
.iso-engineering :is(section,aside){display:block;overflow:auto;background:#0b1828;border:1px solid #30465e;border-radius:8px;min-height:0;position:static;width:auto}
.iso-engineering table{border-spacing:0;width:100%;white-space:nowrap;font-variant-numeric:tabular-nums}
.iso-engineering :is(th,td){padding:9px;text-align:left;border-bottom:1px solid #263a51;max-width:360px;overflow:hidden;text-overflow:ellipsis}
.iso-engineering th{position:sticky;top:0;background:#23384e;z-index:1}
.iso-engineering td:first-child{position:sticky;left:0;background:#152942}
.iso-engineering tr:is(:hover,.chosen) td{background:#164966;cursor:pointer}
.iso-engineering aside{display:flex;flex-direction:column;gap:10px;padding:12px;overflow-wrap:anywhere}
.iso-engineering aside>*{flex:none}
.iso-engineering pre,.iso-engineering textarea{white-space:pre-wrap;font:13px/1.5 monospace}
dialog.iso-engineering [hidden]{display:none!important}
.iso-engineering .et-add{display:grid;gap:5px;grid-template-columns:minmax(0,1fr) auto;margin:5px 0}
.iso-engineering .et-add select:first-child,.iso-engineering .et-add select[aria-label^="Override"]{grid-column:1/-1}
.iso-engineering .et-branch{border-left:2px solid #31536e;margin:6px 0;padding-left:8px}
.iso-engineering summary{color:#8ad9fa;padding:6px 0;overflow-wrap:anywhere}
.iso-engineering summary button{float:right;padding:0 8px}
.iso-engineering .et-fields input:invalid{outline:2px solid #ff9977}
.iso-engineering label{display:grid;align-items:center;grid-template-columns:minmax(0,1fr) 42% 32px;gap:8px;margin:4px 0;font-size:13px}
.iso-engineering .et-actions:last-child{position:sticky;bottom:0;background:#0b1828;padding:8px 0}
.iso-engineering output{flex:1;max-height:70px;overflow:auto}
@media(max-width:760px){.iso-engineering main{grid-template-columns:100%;grid-template-rows:38% 1fr}.iso-engineering nav{flex-wrap:nowrap;overflow:auto}.iso-engineering nav button{white-space:nowrap}.iso-engineering .et-tools small,.iso-engineering header small{display:none}}
`;

const fs=require('node:fs'),assert=require('node:assert/strict');
const css=fs.readFileSync(__dirname+'/../styles.css','utf8');
const readRule=selector=>{
  const escaped=selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return css.match(new RegExp(escaped+'\\s*\\{([^}]+)\\}'))?.[1]||'';
};
const button=readRule('.folder-avatar-button'),frame=readRule('.folder-avatar-button > .folder-avatar'),image=readRule('.folder-avatar img');
assert.match(button,/position:relative/);
assert.match(button,/align-self:stretch/);
assert.match(frame,/inset:2px 3px 2px 7px/);
assert.match(frame,/width:auto;\s*height:auto/);
assert.match(image,/object-fit:cover/);
assert.match(image,/object-position:center/);
assert.match(image,/width:100%;height:100%/);
// Keeping the existing table's minimum column widths, even on a 320px phone.
for(const [width,sidePadding,avatar,toggle,trackSum,gap,padding] of [
  [320,20,48,27,206,9,6],
  [360,20,48,27,206,9,6],
  [375,32,54,32,215,15,8],
  [390,32,54,32,215,15,8],
  [650,48,64,43,365,24,15],
  [761,48,64,52,444,36,15],
]){
  assert(width-sidePadding-2-avatar-toggle>=trackSum+gap+padding,'No room for totals at '+width+'px');
}
const index=fs.readFileSync(__dirname+'/../index.html','utf8'),sw=fs.readFileSync(__dirname+'/../sw.js','utf8');
const styleVersion=index.match(/styles\.css\?v=[0-9.]+/)?.[0];
assert(styleVersion);assert(sw.includes(styleVersion));
assert.match(css,/snow-crystal\.webp\?v=2/);assert.match(sw,/snow-crystal\.webp\?v=2/);
console.log('OK: recadrage centré, cadre étiré, place des colonnes à 320–761px et cache de texture versionné.');

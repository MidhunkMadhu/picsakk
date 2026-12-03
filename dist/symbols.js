// Stable IDs are stored in projects. Text remains editable in the selected typeface.
const items = [];
function addText(group, text, name, keywords = '') {
  const codepoints = Array.from(text, c => c.codePointAt(0).toString(16)).join('-');
  items.push({id: 'text-' + codepoints, text, name, group, keywords});
}

const asciiNames = {
  '!': 'Exclamation mark', '"': 'Quotation mark', '#': 'Hash', '$': 'Dollar', '%': 'Percent',
  '&': 'Ampersand', "'": 'Apostrophe', '(': 'Left parenthesis', ')': 'Right parenthesis',
  '*': 'Asterisk', '+': 'Plus', ',': 'Comma', '-': 'Hyphen', '.': 'Full stop', '/': 'Slash',
  ':': 'Colon', ';': 'Semicolon', '<': 'Less than', '=': 'Equals', '>': 'Greater than',
  '?': 'Question mark', '@': 'At sign', '[': 'Left square bracket', '\\': 'Backslash',
  ']': 'Right square bracket', '^': 'Caret', '_': 'Underscore', '`': 'Grave accent',
  '{': 'Left brace', '|': 'Vertical bar', '}': 'Right brace', '~': 'Tilde',
};
for (let code = 33; code <= 126; code++) {
  const text = String.fromCharCode(code);
  const name = asciiNames[text] || (/\d/.test(text) ? 'Digit ' : text === text.toUpperCase() ? 'Capital ' : 'Lowercase ') + text;
  addText('ASCII', text, name, asciiNames[text] ? 'keyboard punctuation sign' : 'keyboard latin alphanumeric');
}
for (const [text, name] of [
  [':)', 'Smile'], [':D', 'Big grin'], [';)', 'Wink'], [':P', 'Tongue out'], [':(', 'Frown'],
  ['<3', 'Heart'], ['->', 'Right arrow'], ['<-', 'Left arrow'], ['<->', 'Two-way arrow'], ['=>', 'Implies'],
]) addText('ASCII', text, name, 'ascii art emoticon keyboard');

function addTextList(group, rows, keywords) {
  for (const [text, name] of rows) addText(group, text, name, keywords);
}
addTextList('Arrows', [
  ['←','Left arrow'],['↑','Up arrow'],['→','Right arrow'],['↓','Down arrow'],['↔','Two-way arrow'],
  ['↕','Up and down arrow'],['↖','Northwest arrow'],['↗','Northeast arrow'],['↘','Southeast arrow'],
  ['↙','Southwest arrow'],['↩','Back arrow'],['↪','Forward arrow'],['↶','Undo arrow'],['↷','Redo arrow'],
  ['⇐','Left double arrow'],['⇒','Right double arrow'],['⇔','Two-way double arrow'],['⇧','Up outlined arrow'],
  ['⇩','Down outlined arrow'],['➜','Heavy right arrow'],['➤','Arrowhead'],['⟶','Long arrow'],
], 'unicode direction navigation indicator');
addTextList('Punctuation', [
  ['•','Bullet'],['◦','Open bullet'],['‣','Triangular bullet'],['⁃','Hyphen bullet'],['·','Middle dot'],
  ['…','Ellipsis'],['–','En dash'],['—','Em dash'],['―','Horizontal bar'],['“','Opening double quote'],
  ['”','Closing double quote'],['‘','Opening single quote'],['’','Closing single quote'],
  ['«','Left guillemet'],['»','Right guillemet'],['‹','Left angle quote'],['›','Right angle quote'],
  ['※','Reference mark'],['§','Section sign'],['¶','Paragraph mark'],['†','Dagger'],['‡','Double dagger'],
  ['©','Copyright'],['®','Registered'],['™','Trademark'],['°','Degree'],['′','Prime'],['″','Double prime'],
  ['।','Danda'],['॥','Double danda'],['॰','Devanagari abbreviation sign'],
], 'unicode type punctuation typography editorial');
addTextList('Math & currency', [
  ['₹','Indian rupee'],['৳','Bangladeshi taka'],['€','Euro'],['£','Pound'],['¥','Yen'],['¢','Cent'],
  ['±','Plus or minus'],['×','Multiplication'],['÷','Division'],['−','Minus sign'],['≠','Not equal'],
  ['≈','Approximately equal'],['≡','Identical'],['≤','Less than or equal'],['≥','Greater than or equal'],
  ['∞','Infinity'],['√','Square root'],['∑','Sum'],['∏','Product'],['∫','Integral'],['∆','Increment'],
  ['π','Pi'],['µ','Micro'],['∅','Empty set'],['∈','Element of'],['∪','Union'],['∩','Intersection'],
  ['∴','Therefore'],['∵','Because'],['‰','Per mille'],['½','One half'],['¼','One quarter'],
  ['¾','Three quarters'],['⅓','One third'],['⅔','Two thirds'],['¹','Superscript one'],
  ['²','Squared'],['³','Cubed'],['₁','Subscript one'],['₂','Subscript two'],['₃','Subscript three'],
], 'unicode mathematics money science formula units');
addTextList('Marks & ornaments', [
  ['✓','Check mark'],['✔','Bold check'],['✗','Cross mark'],['✕','Multiplication cross'],
  ['☐','Empty checkbox'],['☑','Checked box'],['☒','Crossed box'],['●','Black circle'],['○','White circle'],
  ['◉','Bullseye'],['◎','Double circle'],['▪','Small square'],['▫','Open small square'],['■','Black square'],
  ['□','White square'],['◆','Diamond'],['◇','Hollow diamond'],['▲','Up triangle'],['△','Open up triangle'],
  ['▼','Down triangle'],['▽','Open down triangle'],['★','Filled star'],['☆','Outline star'],
  ['✦','Four-point star'],['✧','Four-point outline star'],['✶','Six-point star'],['✷','Eight-point star'],
  ['✳','Spoked asterisk'],['✺','Sunburst'],['❖','Floral diamond'],['❧','Floral leaf'],['❦','Floral heart'],
  ['♥','Heart suit'],['♡','Outline heart'],['♣','Club'],['♠','Spade'],['♦','Diamond suit'],
  ['♪','Eighth note'],['♫','Musical notes'],['☀','Sun'],['☁','Cloud'],['☂','Umbrella'],['☾','Crescent'],
], 'unicode decoration bullet marker motif');
addTextList('Circled numbers', [
  ['①','One'],['②','Two'],['③','Three'],['④','Four'],['⑤','Five'],['⑥','Six'],['⑦','Seven'],['⑧','Eight'],
  ['⑨','Nine'],['⑩','Ten'],['⑪','Eleven'],['⑫','Twelve'],['⑬','Thirteen'],['⑭','Fourteen'],['⑮','Fifteen'],
  ['⑯','Sixteen'],['⑰','Seventeen'],['⑱','Eighteen'],['⑲','Nineteen'],['⑳','Twenty'],
], 'unicode numbered list circular badge');

// Original single-color artwork in a 32 × 32 design space. 
// Closed filled contours use the even-odd rule so holes stay transparent.
function vector(id, name, group, keywords, fill, stroke = '') {
  items.push({id, name, group, keywords, vector: {fill, stroke}});
}
function shape(id, name, keywords, path) {
  vector('shape-' + id, name, 'Shapes', keywords, path);
}
function radialPath(points, outer, inner = outer) {
  return Array.from({length: points}, (_, i) => {
    const radius = i % 2 ? inner : outer, angle = 2 * Math.PI * i / points - Math.PI / 2;
    return (i ? 'L' : 'M') + (16 + radius * Math.cos(angle)).toFixed(3) + ' ' + (16 + radius * Math.sin(angle)).toFixed(3);
  }).join(' ') + 'Z';
}
shape('circle','Circle','round disc dot','M16 1.5a14.5 14.5 0 1 1 0 29a14.5 14.5 0 1 1 0-29Z');
shape('ring','Ring','circle hollow outline','M16 1.5a14.5 14.5 0 1 1 0 29a14.5 14.5 0 1 1 0-29Z M16 6a10 10 0 1 1 0 20a10 10 0 1 1 0-20Z');
shape('square','Square','block rectangle','M2 2H30V30H2Z');
shape('rounded','Rounded square','card rounded rectangle','M7 2h18q5 0 5 5v18q0 5-5 5H7q-5 0-5-5V7q0-5 5-5Z');
shape('pill','Capsule','label pill rounded badge','M10 7h12a9 9 0 1 1 0 18H10a9 9 0 1 1 0-18Z');
shape('triangle','Triangle','three sides pyramid',radialPath(3,15));
shape('diamond','Diamond','rhombus kite',radialPath(4,15));
shape('pentagon','Pentagon','five sides polygon',radialPath(5,15));
shape('hexagon','Hexagon','six sides polygon honeycomb',radialPath(6,15));
shape('octagon','Octagon','eight sides polygon',radialPath(8,15));
shape('star','Five-point star','favorite rating',radialPath(10,15,6.6));
shape('spark','Four-point sparkle','glint light',radialPath(8,15,4.7));
shape('burst','Starburst','seal badge sunburst',radialPath(32,15,11.8));
shape('arch','Arch','doorway archway','M2 30V16a14 14 0 0 1 28 0v14Z');
shape('semicircle','Semicircle','half circle dome','M1.5 23a14.5 14.5 0 0 1 29 0Z');
shape('ribbon','Ribbon banner','label flag fishtail','M1 7h30l-5 9 5 9H1l5-9Z');
shape('speech','Speech bubble','message chat quote','M6 3H26q4 0 4 4v13q0 4-4 4H14l-8 6v-6q-4 0-4-4V7q0-4 4-4Z');
shape('heart','Heart','love valentine','M16 29C13 26 2 19 2 10a7.5 7.5 0 0 1 14-3a7.5 7.5 0 0 1 14 3c0 9-11 16-14 19Z');
shape('drop','Teardrop','raindrop droplet','M16 1C13 7 5 14 5 20a11 11 0 0 0 22 0c0-6-8-13-11-19Z');
shape('cross','Plus cross','medical add','M12 2h8v10h10v8H20v10h-8V20H2v-8h10Z');
shape('ticket','Ticket','coupon admission label','M2 6h28v6a4 4 0 0 0 0 8v6H2v-6a4 4 0 0 0 0-8Z');

function icons(group, rows) {
  for (const [id, name, keywords, stroke, fill = ''] of rows) vector('icon-' + id, name, group, keywords, fill, stroke);
}
icons('Communication', [
  ['chat','Conversation','talk discussion message','M6 4h16q3 0 3 3v10q0 3-3 3H12l-6 5v-5q-3 0-3-3V7q0-3 3-3Z M12 24h9l5 4v-4q3 0 3-3v-8 M8 10h12 M8 14h7'],
  ['mail','Envelope','email letter contact post','M3 6h26v20H3Z M3 7l13 11L29 7 M4 25l8-8 M28 25l-8-8'],
  ['phone','Telephone','call contact voice','M9 3l5 6-4 4c2 4 5 7 9 9l4-4 6 5c-1 5-4 7-8 5-8-4-13-9-17-17-2-4 0-7 5-8Z'],
  ['mic','Microphone','podcast record voice','M12 7a4 4 0 0 1 8 0v9a4 4 0 0 1-8 0Z M8 14v2a8 8 0 0 0 16 0v-2 M16 24v5 M11 29h10'],
  ['megaphone','Megaphone','announce promotion loudspeaker','M4 13l8-1 14-7v21l-14-6-8-1Z M11 20l2 8H8l-2-9 M12 12v8 M29 12v6'],
  ['bell','Notification bell','alert reminder notification','M5 23c4-3 4-7 4-11a7 7 0 0 1 14 0c0 4 0 8 4 11Z M13 27q3 3 6 0 M16 3V2'],
  ['send','Paper plane','message send airplane','M2 15L30 3l-9 26-6-10-7 6v-8Z M8 17L30 3 15 19'],
  ['globe','Globe','world earth internet language','M16 2a14 14 0 1 1 0 28a14 14 0 1 1 0-28Z M16 2c-8 7-8 21 0 28 8-7 8-21 0-28Z M3 12h26 M3 20h26'],
  ['pin','Location pin','map marker place address','M16 29S6 19 6 12a10 10 0 1 1 20 0c0 7-10 17-10 17Z M16 8a4 4 0 1 1 0 8a4 4 0 1 1 0-8Z'],
  ['people','People','community group team audience','M12 5a4 4 0 1 1 0 8a4 4 0 1 1 0-8Z M3 27v-3a9 9 0 0 1 18 0v3Z M22 7a4 4 0 0 1 0 8 M24 18q6 1 6 8'],
  ['link','Chain link','connection url share','M13 21l-2 2a5 5 0 0 1-7-7l6-6a5 5 0 0 1 7 0 M19 11l2-2a5 5 0 0 1 7 7l-6 6a5 5 0 0 1-7 0 M11 20l10-10'],
  ['hashtag','Hashtag','tag social topic number','M13 3L8 29 M24 3l-5 26 M5 12h23 M3 21h23'],
  ['quote','Quotation marks','quote citation dialogue','','M4 18c0-7 3-11 9-13l1 3c-3 1-5 4-5 7h5v10H4Z M18 18c0-7 3-11 9-13l1 3c-3 1-5 4-5 7h5v10H18Z'],
]);
icons('Media & creativity', [
  ['camera','Camera','photo image picture','M4 9h6l2-4h8l2 4h6q2 0 2 2v14q0 2-2 2H4q-2 0-2-2V11q0-2 2-2Z M16 12a6 6 0 1 1 0 12a6 6 0 1 1 0-12Z M25 13h1'],
  ['image','Landscape photo','photograph picture gallery','M3 4h26v24H3Z M4 24l8-10 6 6 4-5 7 9 M21 8a2 2 0 1 1 0 4a2 2 0 1 1 0-4Z'],
  ['video','Video camera','record film movie','M3 8h17v16H3Z M20 13l9-5v16l-9-5'],
  ['film','Film strip','cinema reel movie','M3 4h26v24H3Z M8 4v24 M24 4v24 M3 10h5 M3 16h5 M3 22h5 M24 10h5 M24 16h5 M24 22h5 M8 16h16'],
  ['play','Play button','watch stream playback','M16 2a14 14 0 1 1 0 28a14 14 0 1 1 0-28Z','M12 9l11 7-11 7Z'],
  ['headphones','Headphones','audio music listen','M4 20v-4a12 12 0 0 1 24 0v4 M4 17h5v10H6q-3 0-3-4v-3q0-3 1-3Z M28 17h-5v10h3q3 0 3-4v-3q0-3-1-3Z'],
  ['music','Music notes','song melody audio','M11 23V7l15-3v16 M11 11l15-3','M10 21c-3-2-8 0-8 3s5 5 8 2q2-2 0-5Z M25 18c-3-2-8 0-8 3s5 5 8 2q2-2 0-5Z'],
  ['pencil','Pencil','write edit drawing','M4 28l2-9L22 3l7 7-16 16Z M6 19l7 7 M19 6l7 7 M6 27l-1-2'],
  ['brush','Paintbrush','art paint design','M12 19L25 3q2-1 4 2L17 22Z M7 22q3-5 7-1c4 5-1 9-12 8q5-2 5-7Z'],
  ['palette','Artist palette','color drawing design','M16 3C8 3 2 9 2 17c0 7 6 12 13 12 4 0 5-2 3-5-2-4 1-6 5-5 10 2 8-16-7-16Z M8 14h1 M12 9h1 M18 8h1 M23 12h1'],
  ['book','Open book','read education pages literature','M2 6q8-2 14 3 6-5 14-3v19q-8-2-14 3-6-5-14-3Z M16 9v19 M6 11l6 2 M20 13l6-2'],
  ['bulb','Light bulb','idea inspiration learn','M11 22c0-4-5-5-5-11a10 10 0 0 1 20 0c0 6-5 7-5 11Z M11 25h10 M13 29h6 M13 14l3 3 3-3 M16 17v5'],
  ['speaker','Speaker','sound audio volume','M3 12h5l8-6v20l-8-6H3Z M21 11q5 5 0 10 M25 7q9 9 0 18'],
  ['frames','Stacked frames','carousel slides gallery','M3 3h20v19H3Z M8 25h18V8 M12 29h18V12'],
]);
icons('Everyday objects', [
  ['house','Home','building address house','M2 15L16 3l14 12 M6 13v15h20V13 M12 28v-9h8v9'],
  ['clock','Clock','time schedule hour','M16 2a14 14 0 1 1 0 28a14 14 0 1 1 0-28Z M16 7v9l6 4'],
  ['calendar','Calendar','date event month','M4 6h24v23H4Z M4 12h24 M10 3v6 M22 3v6 M9 17h3 M16 17h3 M9 22h3'],
  ['coffee','Coffee cup','tea drink cafe break','M4 10h18v9a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8Z M22 12h3a4 4 0 0 1 0 8h-3 M3 29h22 M9 7q-3-2 0-5 M15 7q-3-2 0-5'],
  ['briefcase','Briefcase','work job business','M3 9h26v18H3Z M11 9V5h10v4 M3 14q13 6 26 0 M14 16h4v4h-4Z'],
  ['bag','Shopping bag','retail store market','M5 9h22l2 20H3Z M11 13V8a5 5 0 0 1 10 0v5'],
  ['gift','Wrapped gift','present celebrate birthday','M3 11h26v6H3Z M6 17v12h20V17 M14 11v18 M18 11v18 M16 11C3 11 5 1 10 3q4 1 6 8Z M16 11C29 11 27 1 22 3q-4 1-6 8Z'],
  ['bookmark','Bookmark','reading save favorites','M7 3h18v27l-9-6-9 6Z'],
  ['key','Key','access unlock secure','M12 4a7 7 0 1 0 2 13l11 11 4-4-3-3-2 2-2-2 2-2-5-5a7 7 0 0 0-7-10Z M9 9h1'],
  ['lock','Padlock','privacy password security','M6 13h20v16H6Z M10 13V9a6 6 0 0 1 12 0v4 M16 19v4'],
  ['flag','Flag','milestone marker goal','M6 29V4q5-4 11 0t10 0v14q-4 4-10 0t-11 0'],
  ['trophy','Trophy','winner prize award','M8 3h16v6q0 10-8 11-8-1-8-11Z M8 6H3q0 9 8 9 M24 6h5q0 9-8 9 M16 20v6 M10 29h12l-2-3h-8Z'],
  ['medal','Medal','award winner badge','M7 2l6 13 M13 2l4 9 M19 2l-5 13 M25 2l-7 13 M16 13a8 8 0 1 1 0 16a8 8 0 1 1 0-16Z M16 17l1.2 2.5 2.8.4-2 2 .5 2.8-2.5-1.3-2.5 1.3.5-2.8-2-2 2.8-.4Z'],
  ['flask','Laboratory flask','science chemistry research','M11 3h10 M13 3v9L4 26q-1 3 2 3h20q3 0 2-3l-9-14V3 M9 21h14 M14 25h1'],
  ['laptop','Laptop','computer technology screen','M5 5h22v17H5Z M5 22l-3 5h28l-3-5 M13 24h6'],
  ['basket','Basket','groceries shopping market','M2 14h28l-4 14H6Z M8 14l6-11 M24 14L18 3 M11 18l1 6 M21 18l-1 6'],
]);
icons('Nature & weather', [
  ['sun','Sunshine','weather bright summer','M16 8a8 8 0 1 1 0 16a8 8 0 1 1 0-16Z M16 2v3 M16 27v3 M2 16h3 M27 16h3 M6 6l2 2 M24 24l2 2 M26 6l-2 2 M8 24l-2 2'],
  ['moon','Crescent moon','night lunar sky','M22 4C8 9 12 25 26 24A13 13 0 1 1 22 4Z'],
  ['cloud','Cloud','weather sky cloudy','M8 24a6 6 0 1 1 1-12 9 9 0 0 1 18 2 5 5 0 0 1-1 10Z'],
  ['rain','Rain cloud','weather shower monsoon','M7 19a5 5 0 1 1 1-10 8 8 0 0 1 16-1 5.5 5.5 0 1 1 2 11Z M9 23l-2 5 M16 23l-2 5 M23 23l-2 5'],
  ['rainbow','Rainbow','weather colors arch','M2 25v-2a14 14 0 0 1 28 0v2 M6 25v-2a10 10 0 0 1 20 0v2 M10 25v-2a6 6 0 0 1 12 0v2'],
  ['bolt','Lightning bolt','energy electric spark thunder','','M19 1L4 19h10l-2 12 16-19H17Z'],
  ['leaf','Leaf','plant green eco botanical','M27 3C14 3 3 8 4 18s13 12 18 2q4-8 5-17Z M3 29l18-19 M12 20l-1-7 M15 17l6-1'],
  ['sprout','Seedling','growth sustainability plant','M16 29V17 M16 22C7 22 3 17 3 10q11 0 13 12Z M16 17Q16 3 29 3q0 13-13 14Z'],
  ['flower','Flower','blossom petal bloom','M12 11c-2-10 10-10 8 0 8-6 14 4 5 8 8 6 0 14-7 7-5 8-14 2-10-5-10-2-8-13 4-10Z M16 13a4 4 0 1 1 0 8a4 4 0 1 1 0-8Z'],
  ['mountains','Mountains','outdoors travel peak landscape','M2 27L13 5l8 14 4-7 6 15Z M9 13l4 2 3-4'],
  ['waves','Waves','ocean water sea','M2 8q4 5 7 0 4 5 7 0 4 5 7 0 4 5 7 0 M2 15q4 5 7 0 4 5 7 0 4 5 7 0 4 5 7 0 M2 22q4 5 7 0 4 5 7 0 4 5 7 0 4 5 7 0'],
  ['tree','Tree','forest nature evergreen','M16 2l10 13h-5l8 10H3l8-10H6Z M16 25v5'],
  ['umbrella','Umbrella','rain shelter monsoon','M3 16a13 13 0 0 1 26 0q-4-3-7 0-3-3-6 0-3-3-6 0-4-3-7 0Z M16 16v9a4 4 0 0 0 8 0 M16 2v2'],
]);
icons('Marks & navigation', [
  ['check','Check circle','done verified tick success','M16 2a14 14 0 1 1 0 28a14 14 0 1 1 0-28Z M8 16l5 5 11-12'],
  ['info','Information','help about note','M16 2a14 14 0 1 1 0 28a14 14 0 1 1 0-28Z M13 14h3v10 M12 24h8','M16 7a1.6 1.6 0 1 1 0 3.2a1.6 1.6 0 1 1 0-3.2Z'],
  ['warning','Attention','alert caution warning','M16 3L30 28H2Z M16 12v7 M16 23v.4'],
  ['target','Target','goal aim focus','M16 2a14 14 0 1 1 0 28a14 14 0 1 1 0-28Z M16 8a8 8 0 1 1 0 16a8 8 0 1 1 0-16Z','M16 13a3 3 0 1 1 0 6a3 3 0 1 1 0-6Z'],
  ['search','Magnifier','find explore zoom','M13 3a10 10 0 1 1 0 20a10 10 0 1 1 0-20Z M20 20l9 9'],
  ['compass','Compass','travel explore direction','M16 2a14 14 0 1 1 0 28a14 14 0 1 1 0-28Z M21 9l-3 10-8 5 4-11Z'],
  ['chart','Bar chart','analytics graph statistics','M3 3v26h27 M8 24v-7h4v7Z M16 24V10h4v14Z M24 24V5h4v19Z'],
  ['trend','Rising trend','growth upward graph increase','M3 25l9-10 6 4L29 6 M21 6h8v8'],
  ['list','Checklist','todo check list','M3 7l2 2 4-5 M13 7h16 M3 16l2 2 4-5 M13 16h16 M3 25l2 2 4-5 M13 25h16'],
  ['tag','Price tag','label discount sale','M3 4h12l14 14-11 11L3 14Z M9 8a2 2 0 1 1 0 4a2 2 0 1 1 0-4Z'],
  ['hand-arrow','Forward arrow','pointer swipe next right','M2 13q13 1 19-1V5l10 11-10 11v-7q-11-1-19 1Z'],
  ['turn','Curved arrow','turn back reply navigate','M28 27q0-18-15-18V3L2 13l11 9v-6q10-2 15 11Z'],
  ['map','Folded map','guide travel directions','M2 7l9-4 10 4 9-4v22l-9 4-10-4-9 4Z M11 3v22 M21 7v22'],
]);
icons('Decorative stickers', [
  ['sparkles','Sparkles','magic shimmer glitter','M10 4q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8Z M23 15q1 5 6 6-5 1-6 6-1-5-6-6 5-1 6-6Z M25 3v6 M22 6h6'],
  ['smile','Smiling face','happy emotion joy','M16 2a14 14 0 1 1 0 28a14 14 0 1 1 0-28Z M8 19q8 11 16 0','M11 10a1.8 1.8 0 1 1 0 3.6a1.8 1.8 0 1 1 0-3.6Z M21 10a1.8 1.8 0 1 1 0 3.6a1.8 1.8 0 1 1 0-3.6Z'],
  ['balloon','Balloon','party birthday celebration','M16 2a9 9 0 0 1 9 9c0 6-5 10-9 12-4-2-9-6-9-12a9 9 0 0 1 9-9Z M16 23l-2 3h4Z M16 26q4 1 2 4 M11 10q0-3 3-4'],
  ['confetti','Confetti cone','party celebration popper','M3 29l4-16 12 12Z M7 17l7 9 M13 14q-1-6 4-7 M18 17q5-4 9-3 M21 6l2-3 M25 9l4-2 M24 21l4 2 M7 7l1-3','M17 3h2v2h-2Z M28 18h2v2h-2Z'],
  ['rosette','Award rosette','certificate badge seal','M10 19l-4 10 7-3 3 4 2-10 M18 19l3 10 2-4 5 2-4-10 M16 3l3 2 4 .3 1 3.5 3 2-1.5 4 .2 3.5-3.5 1.3-2.3 3-4-1-3.5 1-2.4-3-3.4-1.3.2-3.5-1.4-4 3-2 1-3.5 4-.3Z M16 8a5 5 0 1 1 0 10a5 5 0 1 1 0-10Z'],
  ['crown','Crown','royal premium winner','M3 8l7 6 6-10 6 10 7-6-3 16H6Z M6 28h20'],
  ['diya','Diya lamp','light festival diwali oil lamp','M3 18q13 3 26 0-2 11-13 11T3 18Z M16 17c-8-4-3-8 1-15-1 5 7 10-1 15Z M7 22q9 4 18 0'],
  ['lotus','Lotus','flower bloom water lily','M16 5q-7 8 0 18 7-10 0-18Z M14 23Q5 21 4 11q7 1 10 6 M18 23q9-2 10-12-7 1-10 6 M14 26Q5 27 2 20 M18 26q9 1 12-6'],
  ['kite','Kite','festival wind paper kite','M2 8l20-5 7 17-18 2Z M2 8l27 12 M22 3L11 22 M11 22c-3 4 3 7 7 4s6-1 6 3'],
  ['diagonal-rays','Accent rays','emphasis highlight hand drawn','M3 21l13-8 M10 26l12-12 M17 30l9-14 M4 13l9-4 M24 6l3-4'],
  ['ripple','Ripple','concentric circles water echo','M16 5a8 8 0 1 1 0 16a8 8 0 1 1 0-16Z M6 20q10 10 20 0 M3 24q13 11 26 0'],
]);

export const library = items;
const byId = new Map(library.map(item => [item.id, item]));
const parsedPaths = new Map();
export function findItem(id) { return byId.get(id); }
function pathFor(data) {
  if (!parsedPaths.has(data)) parsedPaths.set(data, new Path2D(data));
  return parsedPaths.get(data);
}
export function drawSticker(ctx, id, x, y, width, height, color) {
  const item = findItem(id);
  if (!item?.vector || !(width > 0 && height > 0)) return false;
  ctx.save();
  ctx.translate(x, y);
  // Geometric shapes support stretching. Illustrated icons keep their proportions.
  if (item.group === 'Shapes') {
    ctx.scale(width / 32, height / 32);
  } else {
    const size = Math.min(width, height);
    ctx.translate((width - size) / 2, (height - size) / 2);
    ctx.scale(size / 32, size / 32);
  }
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.lineCap = ctx.lineJoin = 'round';
  if (item.vector.fill) ctx.fill(pathFor(item.vector.fill), 'evenodd');
  if (item.vector.stroke) ctx.stroke(pathFor(item.vector.stroke));
  ctx.restore();
  return true;
}

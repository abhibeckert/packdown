/** Packdown browser editor. */
import "./Switch.js";
let runtime;
const DEFAULT_PREFERENCE_KEY = 'markdown-editor.preferences.v1';

// The Markdown glyphs are from Dustin Curtis's public-domain Markdown Mark
// (https://github.com/dcurtis/markdown-mark/blob/master/svg/markdown-mark.svg).
// Retain the original glyph coordinates and margins within each 208×128
// segment; the combined SVG frame supplies the original enclosure.
// Aa retains the natural Gill Sans Bold contours and spacing. Position
// the intact artwork by its ink bounds, rather than stretching its letters.
function modeIcon(mode) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 208 128');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('focusable','false');
    const path = document.createElementNS(ns,'path');
    path.setAttribute('fill','currentColor');
    path.setAttribute('fill-rule','evenodd');
    path.setAttribute('d',mode === 'rich'
        ? 'M89.73 67.13L69 67.13 63.53 53.52H34.37L28.8 67.13H8.07L37.76 0H60.14Z M58.88 41.85L49.05 17.34 39.12 41.85Z M146.93 64.66Q143.1 66.16 139.86 67.08Q136.61 68 132.06 68Q127.75 68 126.05 66.47Q124.36 64.95 123.63 62.77Q120.82 65.05 117.38 66.52Q113.95 68 108.38 68Q103 68 99.68 66.14Q96.36 64.27 95.03 61.44Q93.7 58.6 93.7 55.6Q93.7 51.05 96 48.07Q98.3 45.09 102.18 43.2Q106.05 41.31 112.44 39.28Q116.08 38.12 117.94 37.51Q119.81 36.91 120.73 36.57Q121.65 36.23 122.66 35.7Q122.66 32.11 121.21 30.08Q119.76 28.04 114.91 28.04Q109.2 28.04 104.31 30.56Q99.42 33.08 95.35 37.05V23.68Q98.59 21.36 102.37 19.88Q106.15 18.4 110.26 17.68Q114.38 16.95 118.6 16.95Q129.3 16.95 134.7 21.09Q140.1 25.23 140.1 32.5V51.53Q140.1 54.25 140.61 55.58Q141.12 56.91 142.47 56.91Q144.12 56.91 146.93 55.5Z M122.66 55.21V43.54Q116.46 46.06 113.61 48.07Q110.75 50.08 110.75 53.52Q110.75 55.99 112.18 57.3Q113.61 58.6 115.5 58.6Q117.29 58.6 119.06 57.61Q120.82 56.62 122.66 55.21Z'
        : 'M0 68V0H20L40 25 60 0H80V68H60V29L40 54 20 29V68Z M125 68 95 35H115V0H135V35H155Z');
    // Center the intact Aa in the 208-unit segment (ink midpoint 77.5).
    // Keep the original Markdown Mark's prescribed 30-unit margin.
    path.setAttribute('transform',mode === 'rich' ? 'translate(26.5 30)' : 'translate(30 30)');
    svg.append(path);
    return svg;
}

// The Bold action is outlined from Gill Sans Bold at the same 68-unit
// cap height as the Aa and Markdown artwork. No runtime font is required.
function formatIcon(action) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns,'svg');
    svg.setAttribute('data-markdown-format-icon','');
    if (action === 'bold') svg.setAttribute('data-markdown-bold-icon','');
    svg.setAttribute('viewBox',action === 'italic' ? '0 0 27.38 68' : action === 'strikeThrough' ? '0 0 78 68' : '0 0 62.11 68');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('focusable','false');
    const path = document.createElementNS(ns,'path');
    path.setAttribute('fill','currentColor');
    path.setAttribute('fill-rule',action === 'strikeThrough' ? 'nonzero' : 'evenodd');
    path.setAttribute('d',action === 'italic'
        ? 'M27.38 0L17.29 68H0L9.99 0Z'
        : action === 'strikeThrough'
        ? 'M54.88 48.81Q54.88 55.14 51.64 59.77Q48.40 64.40 42.60 66.86Q36.81 69.32 29.31 69.32Q27.21 69.32 24.17 69.05Q21.12 68.78 16.08 67.56Q11.04 66.34 5.58 63.96L5.58 47.40Q10.70 50.56 15.64 52.66Q20.59 54.75 26.24 54.75Q31.45 54.75 32.98 53.02Q34.52 51.29 34.52 49.78Q34.52 47.05 31.89 45.18Q29.26 43.30 24.24 41.31Q18.69 38.97 14.50 36.22Q10.31 33.46 7.65 29.32Q5 25.18 5 19.53Q5 14.08 7.68 9.67Q10.36 5.26 15.86 2.63Q21.37 0 29.31 0Q34.96 0 39.76 1.10Q44.55 2.19 47.67 3.56Q50.79 4.92 51.96 5.70L51.96 21.53Q47.82 18.56 42.73 16.22Q37.64 13.88 31.84 13.88Q28.04 13.88 26.34 15.34Q24.63 16.81 24.63 18.95Q24.63 20.95 26.34 22.41Q28.04 23.87 32.42 25.96Q40.22 29.62 44.89 32.54Q49.57 35.46 52.22 39.29Q54.88 43.11 54.88 48.81Z'
        : 'M62.11 48.72Q62.11 57.5 56.1 62.75Q50.09 68 39.3 68H0V0H32.87Q39.25 0 43.98 1.23Q48.72 2.45 51.61 4.59Q54.51 6.72 55.93 9.62Q57.35 12.51 57.35 15.95Q57.35 19.67 55.88 22.84Q54.41 26 52.23 28.04Q50.04 30.08 47.84 30.91Q54.8 33.66 58.46 37.85Q62.11 42.05 62.11 48.72Z M38.17 19.58Q38.17 14.67 34.93 13.05Q31.69 11.43 24.83 11.43H20.51V27.72H24.92Q31.94 27.72 35.05 26.1Q38.17 24.48 38.17 19.58Z M41.51 47.88Q41.51 39.15 28.85 39.15H20.51V56.57H28.85Q41.51 56.57 41.51 47.88Z');
    if (action === 'strikeThrough') {
        path.setAttribute('transform','translate(9 0) scale(1 .981)');
        const line = document.createElementNS(ns,'path');
        line.setAttribute('fill','currentColor');
        line.setAttribute('d','M0 28H78V40H0Z');
        svg.append(path,line);
    } else svg.append(path);
    return svg;
}

const codeHighlights=new Map();
function publishCodeHighlights(){
    if(!globalThis.CSS?.highlights||!globalThis.Highlight)return;
    for(const field of codeHighlights.keys())if(!field.isConnected)codeHighlights.delete(field);
    for(const kind of ['string','number']){
        CSS.highlights.set('packdown-code-'+kind,new Highlight(...[...codeHighlights.values()].flatMap(value=>value[kind])));
    }
}

function linkIcon() {
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 90 68');svg.setAttribute('data-markdown-format-icon','');
    svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
    const path=document.createElementNS(ns,'path');
    path.setAttribute('d','M37 18L48 7A18 18 0 0 1 74 33L61 46 M53 50L42 61A18 18 0 0 1 16 35L29 22 M31 47L59 21');
    path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');
    path.setAttribute('stroke-width','9');path.setAttribute('stroke-linecap','round');
    svg.append(path);return svg;
}

function imageIcon() {
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 90 68');svg.setAttribute('data-markdown-format-icon','');
    svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
    const path=document.createElementNS(ns,'path');
    path.setAttribute('d','M5 5H85V63H5Z M7 54L29 31L44 46L61 25L83 49');
    path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');
    path.setAttribute('stroke-width','8');path.setAttribute('stroke-linejoin','round');
    const sun=document.createElementNS(ns,'circle');
    sun.setAttribute('cx','61');sun.setAttribute('cy','18');sun.setAttribute('r','5');sun.setAttribute('fill','currentColor');
    svg.append(path,sun);return svg;
}


// Gill Sans Bold outlines, using the same cap height as the other controls.
// The smaller numeral distinguishes H1–H6 without requiring a runtime font.
function headingIcon(level) {
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 126 68');svg.setAttribute('data-markdown-format-icon','');
    svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
    const digits=[[18.46,67.51,"M18.46 67.51L0.00 67.51L0.00 0.00L18.46 0.00Z"],[51.29,68.44,"M51.29 68.44L0.00 68.44L0.00 67.12Q2.97 64.25 6.53 60.26Q10.08 56.26 15.68 49.68Q18.27 46.71 20.53 43.84Q22.80 40.97 24.40 38.26Q26.01 35.56 27.13 32.30Q28.25 29.03 28.25 25.62Q28.25 20.95 25.55 18.05Q22.85 15.15 18.66 15.15Q10.38 15.15 2.19 23.72L2.19 7.79Q5.07 5.94 6.92 4.82Q8.77 3.70 11.18 2.63Q13.59 1.56 16.90 0.78Q20.21 0.00 24.06 0.00Q30.25 0.00 35.32 2.51Q40.38 5.02 43.28 9.77Q46.18 14.52 46.18 20.85Q46.18 25.33 44.86 29.23Q43.55 33.12 42.13 35.51Q40.72 37.90 38.38 41.40Q34.19 47.64 29.42 53.29L51.29 53.29Z"],[44.03,69.32,"M44.03 49.68Q44.03 54.99 41.94 58.74Q39.85 62.50 36.41 64.86Q32.98 67.22 29.13 68.27Q25.28 69.32 21.68 69.32Q16.56 69.32 10.38 67.88Q4.19 66.44 0.00 64.44L0.00 49.30Q3.41 52.12 7.36 54.04Q11.30 55.97 15.49 55.97Q18.66 55.97 20.82 54.80Q22.99 53.63 24.09 51.85Q25.18 50.07 25.18 48.08Q25.18 45.50 23.82 43.50Q22.46 41.50 19.87 40.31Q17.29 39.11 13.88 39.11L11.69 39.11L11.69 28.25L14.27 28.25Q17.68 28.25 19.90 26.94Q22.11 25.62 23.09 23.80Q24.06 21.97 24.06 20.36Q24.06 17.29 21.70 14.93Q19.34 12.57 15.59 12.57Q12.23 12.57 8.60 13.83Q4.97 15.10 1.80 17.24L1.80 4.29Q6.58 2.29 10.79 1.14Q15.00 0.00 20.26 0.00Q27.91 0.00 33.05 2.97Q38.19 5.94 40.55 10.16Q42.91 14.37 42.91 18.07Q42.91 21.09 41.60 24.11Q40.28 27.13 38.16 29.47Q36.05 31.81 33.76 33.12Q37.80 35.27 40.92 39.07Q44.03 42.87 44.03 49.68Z"],[53.39,67.51,"M53.39 52.95L45.40 52.95L45.40 67.51L27.42 67.51L27.42 52.95L0.00 52.95L0.00 40.09L30.93 0.00L45.40 0.00L45.40 41.36L53.39 41.36Z M27.42 41.36L27.42 19.73L10.67 41.36Z"],[46.47,68.39,"M46.47 46.37Q46.47 52.17 43.77 57.23Q41.06 62.30 35.63 65.35Q30.20 68.39 22.41 68.39Q16.17 68.39 10.47 66.78Q4.77 65.17 0.00 61.91L0.00 47.35Q3.12 49.68 8.79 52.07Q14.47 54.46 18.66 54.46Q23.62 54.46 25.62 51.85Q27.62 49.25 27.62 46.47Q27.62 44.18 26.45 42.13Q25.28 40.09 22.43 38.75Q19.58 37.41 14.76 37.41Q9.45 37.41 4.58 39.36L4.58 0.00L43.69 0.00L43.69 14.22L19.53 14.22L19.53 25.82Q20.31 25.72 21.16 25.65Q22.02 25.57 22.38 25.55Q22.75 25.52 23.82 25.52Q30.64 25.52 35.80 28.40Q40.97 31.27 43.72 36.02Q46.47 40.77 46.47 46.37Z"],[52.75,69.41,"M52.75 45.20Q52.75 49.88 50.93 54.24Q49.10 58.60 45.64 62.06Q42.18 65.52 37.36 67.46Q32.54 69.41 26.69 69.41Q18.27 69.41 12.18 65.69Q6.09 61.96 3.04 55.85Q0.00 49.73 0.00 42.72Q0.00 37.02 1.90 31.25Q3.80 25.48 7.43 19.85Q11.06 14.22 15.88 9.33Q20.70 4.43 26.94 0.00L43.60 5.50Q39.60 8.91 36.68 11.71Q33.76 14.52 31.13 17.54Q28.50 20.56 26.40 23.72Q28.25 23.23 30.88 23.23Q36.83 23.23 41.82 25.96Q46.81 28.69 49.78 33.71Q52.75 38.72 52.75 45.20Z M35.22 44.91Q35.22 40.23 32.61 38.02Q30.01 35.80 26.50 35.80Q21.87 35.80 19.70 38.75Q17.54 41.70 17.54 44.91Q17.54 48.81 20.04 51.54Q22.55 54.26 26.21 54.26Q29.32 54.26 31.32 52.75Q33.32 51.24 34.27 49.08Q35.22 46.91 35.22 44.91Z"]];
    const [width,height,path]=digits[level-1],scale=.75;
    const h=document.createElementNS(ns,'path'),number=document.createElementNS(ns,'path');
    const start=(126-71.31-7-width*scale)/2;
    h.setAttribute('d','M71.31 67.51L51.00 67.51L51.00 41.16L20.36 41.16L20.36 67.51L0.00 67.51L0.00 0.00L20.36 0.00L20.36 24.79L51.00 24.79L51.00 0.00L71.31 0.00Z');h.setAttribute('transform','translate('+start+' 0)');
    number.setAttribute('d',path);number.setAttribute('transform','translate('+(start+78.31)+' '+(68-height*scale)+') scale('+scale+')');
    svg.setAttribute('fill','currentColor');svg.append(h,number);return svg;
}

function tableIcon() {
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 88 68');svg.setAttribute('data-markdown-format-icon','');
    svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
    const path=document.createElementNS(ns,'path');
    path.setAttribute('d','M4 4H84V64H4Z M4 24H84 M4 44H84 M44 4V64');
    path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','8');
    svg.append(path);return svg;
}

function tableControlIcon(operation) {
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 96 68');svg.setAttribute('data-markdown-format-icon','');
    svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
    const path=document.createElementNS(ns,'path');
    const remove=operation.startsWith('remove');
    if(operation==='row'||operation==='remove-row'){
        path.setAttribute('d','M4 4H92V34H4Z M4 19H92 M48 4V34 M38 54H58'+(remove?'':' M48 44V64'));
    }else if(operation==='column'||operation==='remove-column'){
        path.setAttribute('d','M4 4H54V64H4Z M29 4V64 M4 34H54 M66 34H92'+(remove?'':' M79 21V47'));
    }else if(operation==='header'){
        path.setAttribute('d','M4 4H92V64H4Z M4 24H92 M4 44H92 M48 4V64');
        const top=document.createElementNS(ns,'path');top.setAttribute('d','M4 4H92V24H4Z');top.setAttribute('fill','currentColor');svg.append(top);
    }else if(operation==='remove'){
        path.setAttribute('d','M12 14H84 M31 4H65 M22 14L27 64H69L74 14 M39 27V51 M57 27V51');
    }else{
        const widths=[88,48,72,56];
        path.setAttribute('d',widths.map((w,i)=>{
            const x=operation==='align-right'?92-w:operation==='align-center'?48-w/2:4;
            return 'M'+x+' '+(5+i*17)+'H'+(x+w);
        }).join(' '));
    }
    path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','8');
    svg.append(path);return svg;
}

function listIcon(type) {
    const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 100 68');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('focusable','false');
    const path=document.createElementNS(ns,'path');
    path.setAttribute('fill','currentColor');
    path.setAttribute('d','M34 5H100V14H34Z M34 30H100V39H34Z M34 55H100V64H34Z');
    svg.append(path);
    const glyph=document.createElementNS(ns,'path');
    glyph.setAttribute('fill','currentColor');
    if(type==='ordered') glyph.setAttribute('d','M10 0H17V19H10V7L6 10V3Z M5 27Q5 22 14 22Q23 22 23 29Q23 34 13 39H23V44H5V39Q17 32 17 29Q17 27 14 27Q11 27 11 30H5Z M5 48H22V53L16 57Q23 57 23 63Q23 68 14 68Q8 68 5 65V60Q9 63 14 63Q17 63 17 61Q17 59 11 59V55L16 52H5Z');
    else if(type==='task') {
        glyph.setAttribute('fill-rule','evenodd');
        glyph.setAttribute('d','M3 0H25V20H3Z M7 4V16H21V4Z M3 24H25V44H3Z M7 28V40H21V28Z M3 48H25V68H3Z M7 52V64H21V52Z M8 9L11 6L15 10L27 0L30 4L15 17Z');
    } else glyph.setAttribute('d','M6 3H19V16H6Z M6 28H19V41H6Z M6 53H19V66H6Z');
    glyph.dataset.listGlyph = type;
    svg.append(glyph);
    return svg;
}

function indentIcon(action) {
    const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 100 68');
    svg.setAttribute('data-markdown-format-icon','');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('focusable','false');
    const path=document.createElementNS(ns,'path');
    path.setAttribute('fill','currentColor');
    path.setAttribute('d','M0 0H100V8H0Z M42 20H100V28H42Z M42 40H100V48H42Z M0 60H100V68H0Z '+
        (action==='indent'?'M4 18L31.7128 34L4 50Z':'M31.7128 18L4 34L31.7128 50Z'));
    svg.append(path);
    return svg;
}

function modeFrame() {
    const frame = document.createElement('span');
    frame.setAttribute('data-markdown-mode-frame','');
    frame.setAttribute('aria-hidden','true');
    return frame;
}

async function standaloneMount() {
    runtime ||= Promise.all([
        import('./index.js'),
        fetch(new URL('./PackdownDemo.wasm', import.meta.url))
    ]).then(([module, binary]) => module.init({module: binary}));
    await runtime;
    if (typeof globalThis.packdownMount !== 'function') throw new Error('Packdown WASM unavailable.');
    return globalThis.packdownMount;
}

export class PackdownEditor extends HTMLElement {
    static observedAttributes = ['name', 'label', 'value', 'render-theme', 'disabled', 'readonly', 'required'];

    connectedCallback() {
        if (this.root) {
            this.observeColorScheme();
            this.observeMenu();
            this.observeToolbarSpace();
            return;
        }
        this.initialPreferences = this.readPreferences();
        this.classList.add('markdown-field');
        this.root = document.createElement('div');
        this.root.dataset.component = 'packdown-editor';
        this.root.setAttribute('aria-busy', 'true');
        this.root.hidden = true;
        this.root.innerHTML = `<style>
            packdown-editor {
                display:block; position:relative; box-sizing:border-box;
                width:560px; max-width:100%; min-width:min(12rem,100%); min-height:9em;
                --markdown-mark-unit:.01025390625rem;
                --markdown-effective-frame-color:var(--markdown-frame-color,light-dark(#767676,#858585));
                border:1px solid var(--markdown-effective-frame-color);
                border-radius:var(--markdown-border-radius,2px);
                resize:both; overflow:auto;
                color:var(--markdown-field-color,FieldText);
                background:var(--markdown-active-background,var(--markdown-content-background,Field))
            }
            /* The outer editable field owns a single browser-like focus
               indicator. Hosts may supply their own focus theme. */
            packdown-editor:focus-within {
                border-color:var(--markdown-focus-border,var(--markdown-effective-frame-color));
                outline:var(--markdown-focus-outline,1px auto Highlight);
                outline-offset:var(--markdown-focus-outline-offset,0px);
                box-shadow:var(--markdown-focus-shadow,none);
            }
            packdown-editor textarea[data-markdown-source]:focus,
            packdown-editor > textarea:focus {
                outline:none;box-shadow:none;border-color:transparent
            }
            packdown-editor [data-component=packdown-editor] {
                position:relative; height:100%; min-height:9em; container-type:inline-size;
                display:flex;flex-direction:column
            }
            packdown-editor [data-markdown-editor] {
                box-sizing:border-box; width:100%; flex:1 1 auto; min-height:6em;
                padding:var(--markdown-content-padding,.75rem);
                outline:none; overflow:auto; overflow-wrap:anywhere; white-space:normal;
                background:transparent;
                color:var(--markdown-content-color,inherit);
                font:var(--markdown-content-font,inherit)
            }
            /* This invisible float occupies the toolbar's exact rectangle at
               the start of the rich document. It scrolls with the document,
               not the pinned toolbar, and never enters the editable DOM. */
            packdown-editor [data-markdown-editor]::before {
                content:"";float:right;pointer-events:none;
                width:var(--markdown-toolbar-width,0px);
                height:var(--markdown-toolbar-height,0px);
                margin-top:calc(-1 * var(--markdown-toolbar-padding-top,0px));
                margin-right:calc(-1 * var(--markdown-toolbar-padding-right,0px));
                margin-left:.25rem;
            }
            /* Whitespace within paragraphs is editable content; whitespace between
               block elements is only HTML source formatting. */
            packdown-editor [data-markdown-editor] :is(h1,h2,h3,h4,h5,h6) {white-space:pre-wrap;}
            packdown-editor [data-markdown-editor] p {white-space:pre-wrap;margin-block:0 var(--markdown-paragraph-margin,1em)}
            packdown-editor [data-markdown-editor] :is(ul,ol) {padding-inline-start:1.6em;margin-block:0 var(--markdown-paragraph-margin,1em)}
            packdown-editor [data-markdown-editor] blockquote {
                margin:0 0 var(--markdown-paragraph-margin,1em);padding-inline-start:1em;
                border-inline-start:3px solid color-mix(in srgb,currentColor 35%,transparent);
            }
            packdown-editor [data-markdown-editor] blockquote > :last-child {margin-block-end:0}
            packdown-editor [data-markdown-editor] code {font-family:var(--markdown-code-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace)}
            packdown-editor [data-markdown-editor] pre {
                margin:0 0 var(--markdown-paragraph-margin,1em);padding:.6em;
                background:color-mix(in srgb,currentColor 6%,transparent);border-radius:.3em;
                font-family:var(--markdown-code-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);
                white-space:pre-wrap;overflow-wrap:anywhere;tab-size:4;
            }
            packdown-editor [data-markdown-editor] pre code {white-space:pre-wrap;overflow-wrap:anywhere}
            packdown-editor [data-markdown-editor] .packdown-code-line {
                --packdown-indent:0;display:block;min-height:1em;white-space:pre-wrap;overflow-wrap:anywhere;
                padding-inline-start:calc(var(--packdown-indent,0) * 1ch);
                text-indent:calc(var(--packdown-indent,0) * -1ch);
            }
            packdown-editor [data-markdown-editor] .packdown-code-line:has(.packdown-code-line) {
                display:contents;padding:0;text-indent:0;
            }
            packdown-editor [data-markdown-editor] .packdown-code-string,
            packdown-editor ::highlight(packdown-code-string) {
                color:var(--markdown-code-string-color,light-dark(#19652a,#a3d895));
            }
            packdown-editor [data-markdown-editor] .packdown-code-number,
            packdown-editor ::highlight(packdown-code-number) {
                color:var(--markdown-code-number-color,light-dark(#8c4800,#efbc80));
            }
            packdown-editor [data-markdown-editor] table {border-collapse:collapse;margin-block:0 var(--markdown-paragraph-margin,1em);max-inline-size:100%;}
            packdown-editor [data-markdown-editor] :is(td,th) {border:1px solid var(--markdown-table-border,color-mix(in srgb,currentColor 30%,transparent));padding:.25em .6em;min-inline-size:2em;vertical-align:top;text-align:start;white-space:pre-wrap}
            packdown-editor [data-markdown-editor] th {font-weight:bold;background:var(--markdown-table-header-background,color-mix(in srgb,currentColor 6%,transparent))}
            packdown-editor [data-markdown-editor] a {color:var(--markdown-link-color,LinkText)}
            packdown-editor [data-markdown-editor] img {max-inline-size:100%;height:auto;cursor:pointer}
            packdown-editor [data-markdown-link-panel] {
                position:absolute;z-index:4;right:0;top:2.6rem;max-width:100%;
                display:flex;gap:.4rem;align-items:center;flex-wrap:wrap;
                box-sizing:border-box;padding:.5rem;background:var(--markdown-toolbar-background,Canvas);
                color:var(--markdown-toolbar-color,CanvasText);border:1px solid var(--markdown-effective-frame-color);
                border-radius:.4rem;box-shadow:0 2px 8px #0003;
            }
            packdown-editor [data-markdown-link-panel][hidden] {display:none}
            packdown-editor [data-markdown-link-panel] input {min-width:6em;width:15em;flex:1 1 auto;font:inherit}
            packdown-editor [data-markdown-link-error] {flex-basis:100%;font-size:.85em}
            packdown-editor [data-markdown-link-error]:empty {display:none}
            packdown-editor [data-markdown-editor] hr {
                border:0;border-block-start:1px solid color-mix(in srgb,currentColor 45%,transparent);
                margin-block:var(--markdown-paragraph-margin,1em);
            }
            packdown-editor [data-markdown-editor] li {white-space:pre-wrap}
            packdown-editor [data-markdown-editor] li:has(> input[data-packdown-task], > :not(ul,ol) input[data-packdown-task]) {list-style:none}
            packdown-editor [data-markdown-editor] input[data-packdown-task] {
                width:1.3em;height:1.3em;margin:-.2em .4em 0 -1.8em;vertical-align:middle;cursor:pointer;
            }
            packdown-editor [data-markdown-editor] input[data-packdown-task]:disabled {cursor:default}
            packdown-editor [data-markdown-editor] li > :is(ul,ol) {margin-block:0}
            packdown-editor [data-markdown-editor] li > :last-child {margin-block-end:0}
            packdown-editor [data-markdown-editor] > :first-child {margin-block-start:0}
            packdown-editor [data-markdown-toolbar] {
                --markdown-toolbar-row-height:calc(128 * var(--markdown-mark-unit) + .75rem);
                --markdown-mark-height:calc(128 * var(--markdown-mark-unit));
                --markdown-switch-gutter:.375rem;
                --markdown-mark-width:calc(208 * var(--markdown-mark-unit));
                --markdown-segment-ink:calc(203 * var(--markdown-mark-unit));
                --markdown-frame-stroke:calc(10 * var(--markdown-mark-unit));
                --markdown-frame-radius:calc(15 * var(--markdown-mark-unit));
                --markdown-collapsed-width:calc(var(--markdown-mark-width) + 2 * var(--markdown-switch-gutter));
                --markdown-close-width:1.9rem;
                --markdown-segment-width:calc(var(--markdown-segment-ink) + var(--markdown-switch-gutter));
                --markdown-format-button-width:calc(62.11 * var(--markdown-mark-unit) + 1.3rem);
                --markdown-list-segment-width:calc(128 * var(--markdown-mark-unit) + .3rem);
                --markdown-indent-button-width:calc(100 * var(--markdown-mark-unit) + .4rem + 1.5px);
                --markdown-slide-duration:200ms;
                --markdown-slide:var(--markdown-slide-duration) ease;
                position:absolute;top:0;right:0;z-index:2;
                display:block;width:max-content;overflow:hidden;
                min-width:0;max-width:100%;box-sizing:border-box;
                --markdown-toolbar-surface:var(--markdown-toolbar-background,light-dark(ButtonFace,var(--markdown-effective-frame-color)));
                background:var(--markdown-toolbar-surface);
                color:var(--markdown-toolbar-color,ButtonText);
                border-radius:0 max(0px,calc(var(--markdown-border-radius,2px) - 1px)) 0 5px;
            }
            /* Snap the outline and segment widths to the 2× physical pixel grid.
               Keep the original vector glyphs and a fallback for older browsers. */
            @supports (width:round(nearest,1px,.5px)) {
                packdown-editor [data-markdown-toolbar] {
                    --markdown-mark-width:round(nearest,calc(208 * var(--markdown-mark-unit)),.5px);
                    --markdown-segment-ink:round(nearest,calc(203 * var(--markdown-mark-unit)),.5px);
                    --markdown-frame-stroke:round(nearest,calc(10 * var(--markdown-mark-unit)),.5px);
                    --markdown-frame-radius:round(nearest,calc(15 * var(--markdown-mark-unit)),.5px);
                }
            }
            /* Native auto outlines can extend inside the frame. Leave room only
               while focused, so the resting toolbar sits flush with the border. */
            packdown-editor:focus-within [data-markdown-toolbar] {
                clip-path:inset(1px 1px 0 0 round 0 max(0px,calc(var(--markdown-border-radius,2px) - 2px)) 0 5px);
            }
            packdown-editor [data-markdown-toolbar][data-slow-motion] {--markdown-slide-duration:2000ms}
            packdown-editor [data-markdown-toolbar] button:is([data-markdown-action],[data-table-operation]) {
                display:inline-flex;align-items:center;justify-content:center;gap:.6em;
                border:0;box-shadow:none;background:transparent;color:inherit;
                font:inherit;line-height:1.2;min-width:0;margin:0;padding:0 .65rem;
                box-sizing:border-box;height:var(--markdown-toolbar-row-height);
                border-radius:3px;cursor:pointer;
            }
            packdown-editor [data-markdown-toolbar] button:is([data-markdown-action],[data-table-operation]):disabled {
                opacity:.45;cursor:default
            }
            /* The hit target remains attached to the same corner. It
               narrows to fit Close as the real mode segment slides away. */
            packdown-editor [data-markdown-toolbar] button[data-markdown-action=menu] {
                position:absolute;top:0;right:0;z-index:2;
                justify-content:center;padding:0;overflow:hidden;
                box-sizing:border-box;height:var(--markdown-toolbar-row-height);
                width:var(--markdown-close-width);transition:width var(--markdown-slide);
            }
            packdown-editor [data-markdown-toolbar] button[data-markdown-action=menu][aria-expanded=false] {
                width:var(--markdown-collapsed-width)
            }
            packdown-editor [data-markdown-chevron] {
                width:.9em;height:.9em;flex:none;
                transform:translateX(0);transition:transform var(--markdown-slide);
            }
            packdown-editor [aria-expanded=false] > [data-markdown-chevron] {
                transform:translateX(var(--markdown-collapsed-width))
            }
            packdown-editor [data-markdown-menu] {
                display:block;min-width:0;width:max-content;max-width:100%;
            }
            packdown-editor [data-markdown-menu][hidden] {display:block!important}
            /* Intrinsic-width strip anchored to the right. The close slot,
               inactive segment and formatting tools grow in place. The
               icons retain their full size and are revealed through clipping,
               with no opacity animation or substitute selected icon. */
            packdown-editor [data-markdown-menu-content] {
                display:flex;align-items:flex-start;
                width:max-content;max-width:100%;min-width:0;
                min-height:var(--markdown-toolbar-row-height);
                padding-right:var(--markdown-close-width);box-sizing:border-box;
                transition:padding-right var(--markdown-slide);
            }
            packdown-editor [data-markdown-menu][hidden] [data-markdown-menu-content] {padding-right:0}
            /* A contextual second row belongs to the same attached toolbar. */
            packdown-editor :is([data-markdown-table-tools],[data-markdown-heading-tools]) {
                display:flex;align-items:center;justify-content:stretch;width:100%;height:0;overflow:hidden;
                transition:height var(--markdown-slide);box-sizing:border-box;contain:inline-size;
            }
            packdown-editor [data-markdown-menu]:not([hidden]) :is([data-markdown-table-tools],[data-markdown-heading-tools])[data-active] {
                height:var(--markdown-toolbar-row-height);
            }
            packdown-editor [data-markdown-table-tools] button[data-table-operation] {
                flex:1 1 0;min-width:0;width:0;padding:0;position:relative;isolation:isolate;
            }
            packdown-editor [data-markdown-table-tools] button > svg {max-width:calc(100% - 6px)}
            packdown-editor [data-markdown-table-tools] button[aria-pressed]::before {
                content:"";position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);
                width:min(calc(128 * var(--markdown-mark-unit)),100%);height:calc(128 * var(--markdown-mark-unit));
                border-radius:var(--markdown-frame-radius);background:var(--markdown-toolbar-color,ButtonText);
                opacity:0;z-index:-1;pointer-events:none;transition:opacity 120ms ease;
            }
            packdown-editor [data-markdown-table-tools] button[aria-pressed=true]::before {opacity:1}
            packdown-editor [data-markdown-table-tools] button[aria-pressed=true] > svg {color:var(--markdown-toolbar-selected-color,var(--markdown-toolbar-surface))}
            packdown-editor [data-markdown-table-tools] button:focus-visible {outline:2px solid currentColor;outline-offset:-3px}


            packdown-editor [data-markdown-heading-tools] {justify-content:center}
            packdown-editor [data-markdown-headings] {
                display:flex;position:relative;isolation:isolate;align-items:center;
                width:min(100%,calc(6 * (128 * var(--markdown-mark-unit) + .65rem)));
                height:var(--markdown-toolbar-row-height);
                color:inherit;
            }
            packdown-editor [data-markdown-headings] > button {
                display:flex;flex:1 1 0;min-width:0;align-items:center;justify-content:center;
                background:transparent;border:0;box-shadow:none;color:inherit;padding:0;
                position:relative;z-index:1;height:100%;cursor:pointer;
                transition:color 120ms ease;
            }
            packdown-editor [data-markdown-headings] > button > svg {
                pointer-events:none;max-width:calc(100% - 4px);
            }
            packdown-editor [data-markdown-headings]::before {
                content:"";position:absolute;z-index:0;pointer-events:none;
                left:0;top:.375rem;bottom:.375rem;width:calc(100% / 6);
                border-radius:var(--markdown-frame-radius);background:currentColor;
                transform:translateX(calc(var(--markdown-heading-index,1) * 100%));
                transition:transform var(--markdown-slide);visibility:hidden;
            }
            packdown-editor [data-markdown-headings]:not([value=""])::before {visibility:visible}
            packdown-editor [data-markdown-headings][value="1"]::before {border-radius:var(--markdown-frame-radius) 0 0 var(--markdown-frame-radius)}
            packdown-editor [data-markdown-headings][value="6"]::before {border-radius:0 var(--markdown-frame-radius) var(--markdown-frame-radius) 0}
            packdown-editor [data-markdown-headings]::after {
                content:"";position:absolute;inset:.375rem 0;z-index:2;pointer-events:none;
                border:var(--markdown-frame-stroke) solid currentColor;border-radius:var(--markdown-frame-radius);
            }
            packdown-editor [data-markdown-headings] > button[aria-checked=true] {
                color:var(--markdown-toolbar-selected-color,var(--markdown-toolbar-surface));
            }
            packdown-editor [data-markdown-headings] > button:focus-visible {outline:2px solid currentColor;outline-offset:-3px}
            packdown-editor [data-markdown-headings] > button:disabled {opacity:.45;cursor:default}

            packdown-editor [data-markdown-actions] {
                flex:0 0 auto;display:flex;align-items:center;justify-content:flex-end;
                min-height:var(--markdown-toolbar-row-height);
            }
            packdown-editor [data-markdown-formatting] {
                display:flex;justify-content:flex-end;flex:none;overflow:hidden;
                --markdown-list-width:var(--markdown-format-button-width);
                --markdown-strike-count:0;
                --markdown-indent-width:0px;
                --markdown-group-gap:.25rem;
                --markdown-format-width:calc((6 + var(--markdown-strike-count)) * var(--markdown-format-button-width) + var(--markdown-list-width) + var(--markdown-indent-width) + 3 * var(--markdown-group-gap));
                width:var(--markdown-format-width);height:var(--markdown-toolbar-row-height);
                transition:width var(--markdown-slide),height var(--markdown-slide);
            }
            packdown-editor [data-markdown-formatting]:has([data-markdown-action=strikeThrough]:not([inert])) {
                --markdown-strike-count:1;
            }
            packdown-editor [data-markdown-formatting] > button {flex:none;width:var(--markdown-format-button-width)}
            packdown-editor [data-markdown-formatting] > button:is([data-markdown-action=bold],[data-markdown-action=image]) {margin-inline-start:var(--markdown-group-gap)}
            packdown-editor [data-markdown-formatting] > button[data-markdown-action=table] {margin-inline-end:var(--markdown-group-gap)}
            /* Keep the contextual control in the same flex strip. Its actual
               hit area expands with the strip, moving B and I continuously. */
            packdown-editor [data-markdown-formatting]:has([data-markdown-action=indent]:not([inert])) {
                --markdown-indent-width:calc(2 * var(--markdown-indent-button-width));
            }
            packdown-editor [data-markdown-formatting] > button:is([data-markdown-action=strikeThrough],[data-markdown-action=indent],[data-markdown-action=outdent]) {
                padding:0;overflow:hidden;transition:width var(--markdown-slide);
            }
            /* Two separate hit targets form one compact visual indentation pair.
               Put the spare space on the outside, with a 4px gap at the seam. */
            packdown-editor [data-markdown-formatting] > button:is([data-markdown-action=indent],[data-markdown-action=outdent]) {
                width:var(--markdown-indent-button-width);
            }
            packdown-editor [data-markdown-formatting] > button[data-markdown-action=outdent] {justify-content:flex-end}
            packdown-editor [data-markdown-formatting] > button[data-markdown-action=indent] {justify-content:flex-start}
            packdown-editor [data-markdown-action=outdent] > svg {margin-right:2px}
            packdown-editor [data-markdown-action=indent] > svg {margin-left:2px}
            packdown-editor [data-markdown-formatting] > button:is([data-markdown-action=strikeThrough],[data-markdown-action=indent],[data-markdown-action=outdent])[inert] {width:0}
            packdown-editor [data-markdown-menu][hidden] [data-markdown-formatting] {width:0}
            packdown-editor [data-markdown-formatting]:has([data-markdown-list][data-expanded]) {
                --markdown-list-width:calc(2 * var(--markdown-list-segment-width));
            }
            packdown-editor [data-markdown-formatting]:has([data-markdown-list][data-expanded][data-task-visible]) {
                --markdown-list-width:calc(3 * var(--markdown-list-segment-width));
            }
            packdown-editor [data-markdown-list] {
                position:relative;display:flex;flex:none;align-items:center;overflow:hidden;
                width:var(--markdown-list-width);height:var(--markdown-toolbar-row-height);
                transition:width var(--markdown-slide);isolation:isolate;
            }
            packdown-editor [data-markdown-list] > button {
                border:0;box-shadow:none;background:transparent;color:inherit;padding:0;
                display:flex;flex:none;align-items:center;justify-content:center;overflow:hidden;
                position:relative;z-index:1;width:var(--markdown-list-segment-width);
                height:100%;min-width:0;cursor:pointer;transition:width var(--markdown-slide),color 120ms ease;
            }
            packdown-editor [data-markdown-list] > button[disabled] {opacity:.45;cursor:default}
            packdown-editor [data-markdown-list] > button > svg {
                pointer-events:none;flex:none;width:auto;height:calc(68 * var(--markdown-mark-unit));
            }
            packdown-editor [data-markdown-list]:not([data-expanded]) > button[value=unordered] {width:var(--markdown-format-button-width)}
            packdown-editor [data-markdown-list]:not([data-expanded]) > button[value=ordered],
            packdown-editor [data-markdown-list]:not([data-task-visible]) > button[value=task],
            packdown-editor [data-markdown-list]:not([data-expanded]) > button[value=task] {width:0}
            packdown-editor [data-markdown-list]::before {
                content:"";position:absolute;z-index:0;pointer-events:none;
                left:0;top:.375rem;bottom:.375rem;width:var(--markdown-list-segment-width);
                border-radius:var(--markdown-frame-radius);background:currentColor;
                transform:translateX(0);transition:transform var(--markdown-slide);visibility:hidden;
            }
            packdown-editor [data-markdown-list][data-expanded]::before {visibility:visible}
            packdown-editor [data-markdown-list][value=unordered]::before {transform:translateX(0);border-radius:var(--markdown-frame-radius) 0 0 var(--markdown-frame-radius)}
            packdown-editor [data-markdown-list][value=ordered]::before {transform:translateX(100%);border-radius:0 var(--markdown-frame-radius) var(--markdown-frame-radius) 0}
            packdown-editor [data-markdown-list][data-task-visible][value=ordered]::before {border-radius:0}
            packdown-editor [data-markdown-list][value=task]::before {transform:translateX(200%);border-radius:0 var(--markdown-frame-radius) var(--markdown-frame-radius) 0}
            packdown-editor [data-markdown-list][data-expanded]::after {
                content:"";position:absolute;inset:.375rem 0;z-index:2;pointer-events:none;
                border:var(--markdown-frame-stroke) solid currentColor;border-radius:var(--markdown-frame-radius);
            }
            packdown-editor [data-markdown-list][data-expanded] > button[aria-checked=true] {
                color:var(--markdown-toolbar-selected-color,var(--markdown-toolbar-surface));
            }
            @container (max-width:260px) {
                packdown-editor [data-markdown-formatting] {--markdown-format-button-width:calc(128 * var(--markdown-mark-unit) + .3rem)}
            }
            packdown-editor [data-markdown-mode] {

                --packdown-switch-text:var(--markdown-toolbar-color,ButtonText);



                position:relative;display:flex;flex:none;
                width:max-content;height:var(--markdown-toolbar-row-height);
                border:0;border-radius:0;overflow:hidden;
            }
            /* For the moving highlight, the actual icons
               always use the outline colour. Identically placed inverted
               artwork is clipped by one travelling selection, so each icon
               reverses only where the solid colour reaches it. */
            packdown-editor [data-markdown-mode] > button,
            packdown-editor [data-mode-copy] {
                position:relative;display:flex;align-items:center;justify-content:center;
                flex:none;overflow:hidden;width:var(--markdown-segment-width);
                box-sizing:border-box;min-width:0;margin:0;padding:0;line-height:1;border:0;min-height:100%;
                transition:width var(--markdown-slide);
            }
            packdown-editor [data-markdown-mode] > button {
                background:transparent;color:inherit;box-shadow:none;font:inherit;line-height:1;
                border-radius:0;cursor:pointer;
            }
            packdown-editor [data-markdown-mode] > button + button {border:0}
            packdown-editor [data-markdown-mode] > button:focus-visible {
                outline:2px solid currentColor;outline-offset:-3px;
            }
            packdown-editor [data-markdown-mode] > button:disabled {opacity:.5;cursor:default}
            packdown-editor [data-markdown-mode] > button[aria-checked=true] {
                color:var(--packdown-switch-text);background:transparent;
            }
            packdown-editor [data-markdown-menu][hidden] [data-markdown-mode] > button[aria-checked=false],
            packdown-editor [data-markdown-menu][hidden] [data-markdown-mode][value=rich] [data-mode-copy=markdown],
            packdown-editor [data-markdown-menu][hidden] [data-markdown-mode][value=markdown] [data-mode-copy=rich] {width:0}
            packdown-editor [data-markdown-menu][hidden] [data-markdown-mode] > button[aria-checked=true],
            packdown-editor [data-markdown-menu][hidden] [data-markdown-mode][value=rich] [data-mode-copy=rich],
            packdown-editor [data-markdown-menu][hidden] [data-markdown-mode][value=markdown] [data-mode-copy=markdown] {width:var(--markdown-collapsed-width)}
            packdown-editor [data-markdown-mode-highlight] {
                position:absolute;inset:0;display:flex;pointer-events:none;z-index:1;
                background:var(--markdown-toolbar-color,ButtonText);color:var(--markdown-toolbar-selected-color,var(--markdown-toolbar-surface));
                --highlight-radius:var(--markdown-frame-radius);
                clip-path:inset(var(--markdown-switch-gutter) 50% var(--markdown-switch-gutter) var(--markdown-switch-gutter)
                    round var(--highlight-radius) 0 0 var(--highlight-radius));
                transition:clip-path var(--markdown-slide-duration) cubic-bezier(.22,.61,.36,1);
            }
            packdown-editor [data-markdown-mode][value=markdown] [data-markdown-mode-highlight] {
                clip-path:inset(var(--markdown-switch-gutter) var(--markdown-switch-gutter) var(--markdown-switch-gutter) 50%
                    round 0 var(--highlight-radius) var(--highlight-radius) 0);
            }
            packdown-editor [data-markdown-menu][hidden] [data-markdown-mode] [data-markdown-mode-highlight] {
                /* The highlight retracts into the left outline, then
                   slides out of that edge when the toolbar expands. */
                clip-path:inset(var(--markdown-switch-gutter)
                    calc(100% - var(--markdown-switch-gutter))
                    var(--markdown-switch-gutter) var(--markdown-switch-gutter)
                    round var(--highlight-radius));
            }
            packdown-editor [data-markdown-menu][hidden] [data-markdown-mode][value=markdown] [data-markdown-mode-highlight] {
                /* Mirror the collapse origin for the right-hand mode. */
                clip-path:inset(var(--markdown-switch-gutter) var(--markdown-switch-gutter)
                    var(--markdown-switch-gutter) calc(100% - var(--markdown-switch-gutter))
                    round var(--highlight-radius));
            }
            /* Both half-dividers stay the outline colour as the highlight
               slides under them. Collapse to zero width with the switch. */
            packdown-editor [data-markdown-mode] > button::after {
                content:"";position:absolute;pointer-events:none;z-index:2;
                top:50%;transform:translateY(-50%);right:0;
                width:calc(var(--markdown-frame-stroke) / 2);height:var(--markdown-mark-height);
                background:var(--markdown-toolbar-color,ButtonText);
                transition:width var(--markdown-slide);
            }
            packdown-editor [data-markdown-mode] > button + button::after {left:0;right:auto}
            packdown-editor [data-markdown-menu][hidden] [data-markdown-mode] > button::after {width:0}
            packdown-editor [data-markdown-mode] .packdown-switch-icon,
            packdown-editor [data-mode-copy] > svg {
                position:absolute;top:50%;transform:translateY(-50%);
                left:var(--markdown-switch-gutter);
                width:var(--markdown-mark-width);
                height:var(--markdown-mark-height);
            }
            packdown-editor [data-markdown-mode] > button + button .packdown-switch-icon,
            packdown-editor [data-mode-copy=markdown] > svg {left:auto;right:var(--markdown-switch-gutter)}
            packdown-editor [data-markdown-mode-frame] {
                position:absolute;left:var(--markdown-switch-gutter);right:var(--markdown-switch-gutter);
                top:50%;transform:translateY(-50%);height:var(--markdown-mark-height);
                pointer-events:none;z-index:2;color:var(--markdown-toolbar-color,ButtonText);
                box-sizing:border-box;border:var(--markdown-frame-stroke) solid currentColor;
                border-radius:var(--markdown-frame-radius);
            }
            packdown-editor [data-markdown-format-icon] {
                display:block;flex:none;pointer-events:none;
                width:auto;height:calc(68 * var(--markdown-mark-unit));
            }
            packdown-editor :is([data-markdown-action=bold],[data-markdown-action=italic],[data-markdown-action=strikeThrough],[data-markdown-action=link],[data-markdown-action=image],[data-markdown-action=heading]) {position:relative;isolation:isolate}
            packdown-editor :is([data-markdown-action=bold],[data-markdown-action=italic],[data-markdown-action=strikeThrough],[data-markdown-action=link],[data-markdown-action=image],[data-markdown-action=heading])::before {
                content:"";position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);
                width:calc(128 * var(--markdown-mark-unit));height:calc(128 * var(--markdown-mark-unit));
                border-radius:calc(15 * var(--markdown-mark-unit));
                background:var(--markdown-toolbar-color,ButtonText);
                opacity:0;z-index:-1;pointer-events:none;transition:opacity 120ms ease;
            }
            packdown-editor [data-markdown-action=heading]::before {width:min(calc(158 * var(--markdown-mark-unit)),100%)}
            packdown-editor :is([data-markdown-action=bold],[data-markdown-action=italic],[data-markdown-action=strikeThrough],[data-markdown-action=link],[data-markdown-action=image],[data-markdown-action=heading]) > svg {transition:color 120ms ease}
            packdown-editor :is([data-markdown-action=bold],[data-markdown-action=italic],[data-markdown-action=strikeThrough],[data-markdown-action=link],[data-markdown-action=image],[data-markdown-action=heading])[aria-pressed=true]::before {opacity:1}
            packdown-editor :is([data-markdown-action=bold],[data-markdown-action=italic],[data-markdown-action=strikeThrough],[data-markdown-action=link],[data-markdown-action=image],[data-markdown-action=heading])[aria-pressed=true] > svg {
                color:var(--markdown-toolbar-selected-color,var(--markdown-toolbar-surface));
            }
            @container (max-width: 420px) {
                packdown-editor [data-markdown-actions] {flex-direction:column-reverse;align-items:flex-end}
                packdown-editor [data-markdown-formatting] {width:var(--markdown-format-width)}
                packdown-editor [data-markdown-menu][hidden] [data-markdown-formatting] {width:0;height:0}
                packdown-editor [data-markdown-chevron] {transform:rotate(-90deg)}
                packdown-editor [aria-expanded=false] > [data-markdown-chevron] {transform:translateX(var(--markdown-collapsed-width)) rotate(-90deg)}
            }
            @media (max-width:640px) {
                packdown-editor [data-markdown-actions] {flex-direction:column-reverse;align-items:flex-end}
                packdown-editor [data-markdown-formatting] {width:var(--markdown-format-width)}
                packdown-editor [data-markdown-menu][hidden] [data-markdown-formatting] {width:0;height:0}
                packdown-editor [data-markdown-chevron] {transform:rotate(-90deg)}
                packdown-editor [aria-expanded=false] > [data-markdown-chevron] {transform:translateX(var(--markdown-collapsed-width)) rotate(-90deg)}
            }
            @media (prefers-reduced-motion:reduce) {
                packdown-editor :is([data-markdown-menu-content],[data-markdown-chevron],[data-markdown-formatting],[data-markdown-action=menu],[data-markdown-mode] > button),
                packdown-editor [data-markdown-toolbar] button[data-markdown-action=menu],
                packdown-editor [data-markdown-formatting] > button:is([data-markdown-action=strikeThrough],[data-markdown-action=indent],[data-markdown-action=outdent]),
                packdown-editor [data-markdown-list],packdown-editor [data-markdown-list] > button,packdown-editor [data-markdown-list]::before,
                packdown-editor [data-markdown-table-tools],packdown-editor [data-markdown-table-tools] button::before,
                packdown-editor [data-markdown-heading-tools],packdown-editor [data-markdown-headings]::before,packdown-editor [data-markdown-headings] > button,
                packdown-editor [data-markdown-mode-highlight],
                packdown-editor [data-mode-copy],
                packdown-editor [data-markdown-mode] > button::after,
                packdown-editor :is([data-markdown-action=bold],[data-markdown-action=italic],[data-markdown-action=strikeThrough],[data-markdown-action=link],[data-markdown-action=image],[data-markdown-action=heading])::before,
                packdown-editor :is([data-markdown-action=bold],[data-markdown-action=italic],[data-markdown-action=strikeThrough],[data-markdown-action=link],[data-markdown-action=image],[data-markdown-action=heading]) > svg {transition:none}
            }
            packdown-editor textarea[data-markdown-source] {
                display:block;box-sizing:border-box;width:100%;flex:1 1 auto;min-height:6em;
                padding:var(--markdown-content-padding,.75rem);
                border:0;outline:none;resize:none;overflow:auto;white-space:pre-wrap;margin:0;box-shadow:none;
                background:transparent;
                color:var(--markdown-content-color,inherit);
                font:1em/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
            }
            packdown-editor [hidden]:not([data-markdown-menu]) {display:none!important}
            packdown-editor > textarea {
                display:block;width:100%;height:100%;min-height:9em;box-sizing:border-box;resize:none;
                border:0;outline:none;margin:0;box-shadow:none;
                padding:var(--markdown-content-padding,.75rem);
                background:transparent;
                color:var(--markdown-content-color,inherit);
                font:var(--markdown-content-font,inherit)
            }
        </style>
        <div data-markdown-toolbar>
            <button type="button" data-markdown-action="menu" aria-label="Formatting" aria-expanded="false"><svg data-markdown-chevron aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="M5.5 3l5 5-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
            <div data-markdown-menu role="toolbar" aria-label="Formatting tools" hidden>
                <div data-markdown-menu-content>
                    <div data-markdown-actions inert>
                        <div data-markdown-formatting>
                            <button type="button" data-markdown-action="heading" aria-label="Heading 2" aria-pressed="false"></button>
                            <packdown-switch data-markdown-list label="List type"></packdown-switch>
                            <button type="button" data-markdown-action="outdent" aria-label="Decrease indentation" inert></button>
                            <button type="button" data-markdown-action="indent" aria-label="Increase indentation" inert></button>
                            <button type="button" data-markdown-action="bold" aria-label="Bold" aria-pressed="false"></button>
                            <button type="button" data-markdown-action="italic" aria-label="Italic" aria-pressed="false"></button>
                            <button type="button" data-markdown-action="strikeThrough" aria-label="Strikethrough" aria-pressed="false" inert></button>
                            <button type="button" data-markdown-action="link" aria-label="Link" aria-pressed="false" aria-expanded="false"></button>
                            <button type="button" data-markdown-action="image" aria-label="Image" aria-pressed="false" aria-expanded="false"></button>
                            <button type="button" data-markdown-action="table" aria-label="Create table"></button>
                        </div>
                        <packdown-switch data-markdown-mode label="Editor mode"></packdown-switch>
                    </div>
                </div>
                <div data-markdown-heading-tools role="group" aria-label="Headings" inert><packdown-switch data-markdown-headings label="Heading level"></packdown-switch></div>
                <div data-markdown-table-tools role="group" aria-label="Table tools" inert>
                    <button type="button" data-table-operation="row" aria-label="Add row"></button>
                    <button type="button" data-table-operation="remove-row" aria-label="Remove row"></button>
                    <button type="button" data-table-operation="column" aria-label="Add column"></button>
                    <button type="button" data-table-operation="remove-column" aria-label="Remove column"></button>
                    <button type="button" data-table-operation="header" aria-label="Header row" aria-pressed="false"></button>
                    <button type="button" data-table-operation="align-left" aria-label="Align column left" aria-pressed="false"></button>
                    <button type="button" data-table-operation="align-center" aria-label="Align column centre" aria-pressed="false"></button>
                    <button type="button" data-table-operation="align-right" aria-label="Align column right" aria-pressed="false"></button>
                    <button type="button" data-table-operation="remove" aria-label="Remove table"></button>
                </div>
            </div>
        </div>
        <div data-markdown-link-panel hidden role="group" aria-label="Edit link">
            <input data-markdown-link-url type="text" inputmode="url" autocomplete="off" spellcheck="false" aria-label="Link URL" placeholder="URL">
            <span data-markdown-link-error role="status"></span>
        </div>
        <div data-markdown-editor></div>
        <textarea data-markdown-source aria-label="Markdown source" spellcheck="false" hidden></textarea>
        <textarea data-markdown-output hidden></textarea>`;
        this.editor = this.root.querySelector('[data-markdown-editor]');
        this.sourceEditor = this.root.querySelector('[data-markdown-source]');
        this.modeSwitch = this.root.querySelector('[data-markdown-mode]');
        // Swift and source-mode commands share the same transient selection
        // state. It is not a preference and never affects the document.
        this.root.packdownBeginFormat = (action, removing) => this.beginFormat(action, removing);
        this.root.packdownEndFormat = () => this.endFormat();
        this.root.packdownKeepStrike = () => this.keepStrikeSelection();
        this.root.addEventListener('input', event => {
            if ([this.editor,this.sourceEditor].includes(event.target) && !this.strikeRetention?.pending) {
                this.clearStrikeRetention();
            }
            if ([this.editor,this.sourceEditor].includes(event.target) && !this.taskRetention?.pending) this.taskRetention=null;
        },true);
        for (const content of [this.editor,this.sourceEditor]) {
            content.addEventListener('blur',()=>{this.clearStrikeRetention();this.taskRetention=null;});
        }
        for (const button of this.root.querySelectorAll('[data-markdown-formatting] > button')) {
            const action=button.dataset.markdownAction;
            button.append(action==='heading'?headingIcon(2):action==='table'?tableIcon():action==='image'?imageIcon():action==='link'?linkIcon():['indent','outdent'].includes(action)?indentIcon(action):formatIcon(action));
        }
        this.listSwitch=this.root.querySelector('[data-markdown-list]');
        this.listSwitch.allowEmptySelection=true;
        this.listSwitch.options=[
            {value:'unordered',label:'Bulleted list',icon:listIcon('unordered')},
            {value:'ordered',label:'Numbered list',icon:listIcon('ordered')},
            {value:'task',label:'Task list',icon:listIcon('task')}
        ];
        this.listSwitch.addEventListener('input',event=>event.stopPropagation());
        this.listSwitch.addEventListener('change',event=>{
            event.stopPropagation();
            const value=this.listSwitch.value||'none';
            const retain=this.lastListValue==='task'&&value!=='task'&&value!=='none';
            this.taskRetention=retain?{pending:true}:null;
            if(this.mode==='markdown')this.applySourceList(value);
            else this.root.packdownApplyList?.(this.root,value);
            if(retain){
                this.taskRetention={selection:this.strikeSelection()};
                this.updateList(this.lastListValue);
            }
        });
        this.headingButton=this.root.querySelector('[data-markdown-action=heading]');
        this.headingTools=this.root.querySelector('[data-markdown-heading-tools]');
        this.headingSwitch=this.headingTools.querySelector('packdown-switch');
        this.headingSwitch.allowEmptySelection=true;
        this.headingSwitch.options=Array.from({length:6},(_,i)=>({value:String(i+1),label:'Heading '+(i+1),icon:headingIcon(i+1)}));
        this.headingSwitch.addEventListener('input',event=>event.stopPropagation());
        this.headingSwitch.addEventListener('change',event=>{
            event.stopPropagation();
            this.applyHeading(Number(this.headingSwitch.value)||0);
        });
        this.headingTools.addEventListener('mousedown',event=>{if(event.target.closest('button'))event.preventDefault();});
        this.tableButton=this.root.querySelector('[data-markdown-action=table]');
        this.tableTools=this.root.querySelector('[data-markdown-table-tools]');
        for(const button of this.tableTools.querySelectorAll('button'))button.append(tableControlIcon(button.dataset.tableOperation));
        this.tableTools.addEventListener('mousedown',event=>{if(event.target.closest('button'))event.preventDefault();});
        this.tableTools.addEventListener('click',event=>{
            const button=event.target.closest('[data-table-operation]'),operation=button?.dataset.tableOperation;
            if(!operation)return;
            if(operation.startsWith('align-'))this.editTable('align',button.getAttribute('aria-pressed')==='true'?'':operation.slice(6));
            else this.editTable(operation);
        });
        this.root.addEventListener('focusout',()=>setTimeout(()=>{if(!this.root.contains(document.activeElement))this.updateTableContext(null);},0));
        this.root.packdownUpdateTable=()=>this.updateTableContext();
        this.root.packdownPrepareTables=()=>this.prepareTables();
        this.root.packdownFocusNewTable=()=>this.focusNewTable();
        this.root.packdownTableKey=event=>this.tableKey(event);
        this.root.packdownPasteTable=text=>this.pasteTable(text);
        this.linkButton=this.root.querySelector('[data-markdown-action=link]');
        this.imageButton=this.root.querySelector('[data-markdown-action=image]');
        this.linkPanel=this.root.querySelector('[data-markdown-link-panel]');
        this.linkURL=this.linkPanel.querySelector('input');
        this.linkPanel.addEventListener('input',event=>{event.stopPropagation();this.applyLink();});
        this.root.packdownUpdateLink=()=>this.updateLink();
        this.root.packdownAfterLink=()=>this.afterLink();
        this.root.packdownPrepareCode=()=>this.prepareCode();
        this.root.packdownRefreshCode=()=>this.refreshCode();
        this.root.packdownCodeText=node=>this.codeText(node);
        this.root.packdownFoundCodeToken=(start,end,kind)=>this.codeTokenRanges.push({start,end,kind});
        this.root.packdownCodeKey=event=>this.codeKey(event);
        this.root.packdownPasteCode=text=>this.pasteCode(text);
        this.root.packdownFocusNewCode=()=>this.focusNewCode();
        this.root.packdownAfterInlineCode=()=>this.afterInlineCode();
        this.editor.addEventListener('copy',event=>this.copyCode(event));
        this.root.packdownFoundLink=(start,labelStart,labelEnd,end,url,title,automatic)=>{
            this.foundLink={start,labelStart,labelEnd,end,url,title,automatic};
        };
        this.linkPanel.addEventListener('keydown',event=>{
            if(event.key==='Enter'){event.preventDefault();event.stopPropagation();this.closeLinkPanel(true);}
            if(event.key==='Escape'){event.preventDefault();event.stopPropagation();this.cancelLinkPanel();}
        });
        this.linkPanel.addEventListener('focusout',()=>setTimeout(()=>{
            if(!this.linkPanel.hidden&&!this.linkEdit?.updating&&!this.linkPanel.contains(document.activeElement)&&document.activeElement!==this.linkButton&&document.activeElement!==this.imageButton)this.closeLinkPanel(false);
        },0));
        this.root.packdownUpdateList=value=>this.updateList(value);
        this.root.packdownSetTask=(item,checked)=>this.setTask(item,checked);
        this.root.packdownTaskBox=item=>this.taskBox(item);
        this.root.packdownSelectedItems=()=>this.selectedItems();
        this.root.packdownCleanTasks=()=>this.cleanTasks();
        this.root.packdownNormalizeQuotes=()=>this.normalizeQuotes();
        this.root.packdownEmptyQuoteLine=()=>this.emptyQuoteLine();
        this.root.packdownUpdateIndent=(available,increase,decrease)=>this.updateIndent(available,increase,decrease);
        this.updateList('none');
        this.updateIndent(false,false,false);
        this.modeSwitch.options = [
            {value:'rich',label:'Rich Text',icon:modeIcon('rich')},
            {value:'markdown',label:'Markdown',icon:modeIcon('markdown')}
        ];
        const highlight = document.createElement('span');
        highlight.setAttribute('data-markdown-mode-highlight','');
        highlight.setAttribute('aria-hidden','true');
        for (const mode of ['rich','markdown']) {
            const copy = document.createElement('span');
            copy.dataset.modeCopy = mode;
            copy.append(modeIcon(mode));
            highlight.append(copy);
        }
        this.modeSwitch.append(highlight,modeFrame());
        this.modeSwitch.value = 'rich';
        this.root.dataset.editorMode = 'rich';
        this.modeSwitch.addEventListener('input', event => event.stopPropagation());
        this.modeSwitch.addEventListener('change', event => {
            event.stopPropagation();
            this.setMode(this.modeSwitch.value);
            this.savePreferences({mode:this.modeSwitch.value});
        });
        const toolbar = this.root.querySelector('[data-markdown-toolbar]');
        const menu = toolbar.querySelector('[data-markdown-menu]');
        menu.hidden = this.initialPreferences.toolbarOpen === false;
        toolbar.querySelector('[data-markdown-action=menu]').setAttribute('aria-expanded',String(!menu.hidden));
        // Sample Shift when an animation is triggered, just like macOS's
        // slow-motion transitions. Keep that speed for the whole motion.
        this.root.addEventListener('click', event => {
            const box=event.target.closest?.('input[data-packdown-task]');
            if(box){
                event.preventDefault();
                if(this.editor.contentEditable==='true')this.toggleTaskBox(box);
                return;
            }
            if (event.target.closest?.('[data-markdown-action=menu], [data-markdown-action=heading], [data-markdown-mode] > button, [data-markdown-list] > button, [data-markdown-headings] > button, [data-table-operation]')) {
                toolbar.toggleAttribute('data-slow-motion',event.shiftKey);
            }
            const format = event.target.closest?.('[data-markdown-formatting] > button')?.dataset.markdownAction;
            if(format==='heading'){
                event.preventDefault();event.stopImmediatePropagation();
                this.applyHeading(this.headingContext().level?0:2);return;
            }
            if(format==='table'){
                event.preventDefault();event.stopImmediatePropagation();this.openTable();return;
            }
            if(format==='link'||format==='image'){
                event.preventDefault();event.stopImmediatePropagation();this.openLinkPanel(format);return;
            }
            const image=event.target.closest?.('[data-markdown-editor] img');
            if(image&&this.editor.contentEditable==='true'){
                event.preventDefault();
                const range=document.createRange();range.selectNode(image);
                const selection=window.getSelection();this.editor.focus();selection.removeAllRanges();selection.addRange(range);
                this.updateLink();return;
            }
            if(event.target.closest?.('[data-markdown-editor] a'))event.preventDefault();
            if (this.mode === 'markdown' && format) {
                event.preventDefault();
                event.stopImmediatePropagation();
                if(format==='indent'||format==='outdent')this.changeSourceIndent(format==='outdent');
                else this.toggleSourceFormat(format);
            }
        },true);
        this.root.addEventListener('keydown', event => {
            if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'&&!this.linkPanel.contains(event.target)){
                event.preventDefault();event.stopImmediatePropagation();this.openLinkPanel();return;
            }
            if (event.key === 'Escape' || (event.target.closest?.('[data-markdown-mode]') &&
                ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))) {
                toolbar.toggleAttribute('data-slow-motion',event.shiftKey);
            }
        },true);
        this.sourceEditor.addEventListener('keydown',event => {
            if (event.isComposing) return;
            if (this.sourceQuoteKey(event)||this.sourceListKey(event)) return;
            const key = event.key.toLowerCase();
            if (['b','i'].includes(key) && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                this.toggleSourceFormat(key === 'b' ? 'bold' : 'italic');
            }
        });
        this.sourceEditor.addEventListener('select',()=>this.syncSourceFormats());
        this.sourceEditor.addEventListener('selectionchange',()=>this.syncSourceFormats());
        this.sourceEditor.addEventListener('input', event => {
            event.stopPropagation();
            if (this.mode !== 'markdown') return;
            this.output.value = this.sourceEditor.value;
            this.syncSourceFormats();
            this.dispatchEvent(new Event('input', {bubbles:true}));
        });
        this.sourceEditor.addEventListener('focus', () => { this.sourceFocusValue = this.value; this.syncSourceFormats(); });
        this.sourceEditor.addEventListener('blur', () => {
            if (this.sourceFocusValue !== this.value) this.dispatchEvent(new Event('change', {bubbles:true}));
        });
        this.output = this.root.querySelector('[data-markdown-output]');
        this.fallback = document.createElement('textarea');
        this.fallback.value = this.pendingValue ?? this.getAttribute('value') ?? '';
        this.fallback.defaultValue = this.fallback.value;
        this.append(this.fallback, this.root);
        this.syncAttributes();
        this.observeColorScheme();
        this.ready = this.initialize();
        this.observeMenu();
        this.observeToolbarSpace();
    }

    disconnectedCallback() {
        codeHighlights.delete(this);publishCodeHighlights();
        this.colorSchemeQuery?.removeEventListener('change', this.colorSchemeChanged);
        this.colorSchemeQuery = null;
        this.menuObserver?.disconnect();
        this.menuObserver = null;
        this.toolbarObserver?.disconnect();
        this.toolbarObserver = null;
    }

    observeToolbarSpace() {
        if (this.toolbarObserver) return;
        const toolbar = this.root.querySelector('[data-markdown-toolbar]');
        const update = () => {
            const rect = toolbar.getBoundingClientRect();
            const padding = getComputedStyle(this.editor);
            for (const [name, value] of [
                ['width', rect.width + 'px'],
                ['height', rect.height + 'px'],
                ['padding-top', padding.paddingTop],
                ['padding-right', padding.paddingRight],
            ]) {
                const property = '--markdown-toolbar-' + name;
                if (this.root.style.getPropertyValue(property) !== value) this.root.style.setProperty(property,value);
            }
        };
        this.toolbarObserver = new ResizeObserver(update);
        this.toolbarObserver.observe(toolbar);
        this.toolbarObserver.observe(this.editor);
        update();
    }

    observeMenu() {
        if (this.menuObserver) return;
        const menu = this.root.querySelector('[data-markdown-menu]');
        const actions = menu.querySelector('[data-markdown-actions]');
        const trigger = this.root.querySelector('[data-markdown-action=menu]');
        const sync = () => {
            actions.inert = menu.hidden;
            this.tableTools.inert=menu.hidden||!this.tableTools.hasAttribute('data-active');
            this.headingTools.inert=menu.hidden||!this.headingTools.hasAttribute('data-active');
            trigger.setAttribute('aria-label', menu.hidden ? 'Show formatting tools' : 'Hide formatting tools');
        };
        this.menuObserver = new MutationObserver(() => {
            sync();
            this.savePreferences({toolbarOpen:!menu.hidden});
        });
        this.menuObserver.observe(menu, {attributes:true,attributeFilter:['hidden']});
        sync();
    }

    /** Optional synchronous Storage-compatible adapter. Defaults to this
     *  browser's localStorage; null disables persistence. Hosts may use their
     *  own getItem/setItem implementation and preference-key namespace.
     *  Read and write only presentation preferences, never document content.
     */
    get preferenceKey() { return this.getAttribute('preference-key') ?? DEFAULT_PREFERENCE_KEY; }

    getPreferenceStorage() {
        return this.preferenceStorage === undefined ? globalThis.localStorage : this.preferenceStorage;
    }

    readPreferences() {
        try {
            if (!this.preferenceKey) return {};
            const saved = JSON.parse(this.getPreferenceStorage()?.getItem(this.preferenceKey) ?? 'null');
            const preferences = {};
            if (saved?.mode === 'rich' || saved?.mode === 'markdown') preferences.mode = saved.mode;
            if (typeof saved?.toolbarOpen === 'boolean') preferences.toolbarOpen = saved.toolbarOpen;
            return preferences;
        } catch {
            // Blocked storage, malformed JSON or unavailable adapter is not
            // an editor failure. Start in rich text with an open toolbar.
            return {};
        }
    }

    savePreferences(change) {
        try {
            if (!this.preferenceKey) return;
            // Merge each explicit change with the latest stored preferences:
            // another editor may have changed the other setting meanwhile.
            const storage = this.getPreferenceStorage();
            if (storage) storage.setItem(this.preferenceKey, JSON.stringify({...this.readPreferences(),...change}));
        } catch {
            // Editing and formatting work without persistent storage.
        }
    }

    /** Provide independent presentation settings for light and dark mode.
     *  The caller can also continue to use ordinary CSS theme variables.
     */
    set contentThemes(themes) {
        this.themes = themes ?? {};
        this.applyContentTheme();
    }

    get contentThemes() { return this.themes ?? {}; }

    observeColorScheme() {
        if (!this.colorSchemeQuery) {
            this.colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
            this.colorSchemeChanged ??= () => this.applyContentTheme();
            this.colorSchemeQuery.addEventListener('change', this.colorSchemeChanged);
        }
        this.applyContentTheme();
    }

    applyContentTheme() {
        if (!this.editor || !this.fallback) return;
        const scheme = this.colorSchemeQuery?.matches ? 'dark' : 'light';
        const themes = this.contentThemes;
        const theme = {...themes.light, ...(scheme === 'dark' ? themes.dark : {})};
        // Paint the content background once across the entire field, including
        // the space alongside the attached toolbar. Its own surface/colour
        // still come from the host's control theme.
        if (typeof theme.background === 'string' && CSS.supports('background', theme.background)) {
            this.style.setProperty('--markdown-active-background', theme.background);
        } else {
            this.style.removeProperty('--markdown-active-background');
        }
        // Only presentation properties are accepted; never embed styles in source.
        for (const content of [this.editor, this.fallback, this.sourceEditor]) {
            content.dataset.contentColorScheme = scheme;
            for (const [key, css, validate] of [
                ['color', '--markdown-content-color', 'color'],
                ['font', '--markdown-content-font', 'font'],
                ['padding', '--markdown-content-padding', 'padding'],
                ['paragraphMargin', '--markdown-paragraph-margin', 'margin-bottom'],
            ]) {
                const value = theme[key];
                if (typeof value === 'string' && CSS.supports(validate, value)) content.style.setProperty(css, value);
                else content.style.removeProperty(css);
            }
            content.style.colorScheme = themes.light || themes.dark ? scheme : '';
        }
    }

    get value() { return this.active ? this.output.value : this.fallback?.value ?? this.pendingValue ?? this.getAttribute('value') ?? ''; }
    set value(value) {
        const source = String(value ?? '');
        this.pendingValue = source;
        if (this.root) {this.clearStrikeRetention();if(this.linkPanel&&!this.linkPanel.hidden)this.closeLinkPanel(false);}
        if (this.fallback) this.fallback.value = source;
        if (this.active) {
            if (this.mode === 'markdown') {
                this.output.value = source;
                this.sourceEditor.value = source;
            } else {
                this.mountEditor(this.root, {source, theme: this.getAttribute('render-theme') || ''});
            }
        }
    }

    get mode() { return this.root?.dataset.editorMode ?? this.pendingMode ?? 'rich'; }
    set mode(value) { this.setMode(value); }

    closeToolbar() {
        this.root.querySelector('[data-markdown-menu]').hidden = true;
        this.root.querySelector('[data-markdown-action=menu]').setAttribute('aria-expanded','false');
    }

    updateList(value) {
        this.lastListValue=value;
        const selected=value==='none'?'':value;
        const current=this.strikeSelection();
        const retained=this.taskRetention?.pending || (current && this.taskRetention?.selection && current.every((v,i)=>v===this.taskRetention.selection[i]));
        if(!retained)this.taskRetention=null;
        const taskVisible=!!selected&&(selected==='task'||!!retained);
        this.listSwitch.toggleAttribute('data-task-visible',taskVisible);
        if(this.listSwitch.value!==selected)this.listSwitch.value=selected;
        this.listSwitch.toggleAttribute('data-expanded',!!selected);
        for(const button of this.listSwitch.querySelectorAll('button')){
            button.inert=(!selected&&button.value!=='unordered')||(button.value==='task'&&!taskVisible);
        }
    }

    linkContext(kind='link') {
        if(this.hasAttribute('disabled')||this.hasAttribute('readonly'))return null;
        if(this.mode==='markdown'){
            const source=this.sourceEditor;
            if(document.activeElement!==source)return null;
            const {start,lines,selectionStart,selectionEnd}=this.sourceLines();
            if(lines.length!==1)return null;
            this.foundLink=null;
            this.root.packdownFindLink?.(this.root,lines[0],selectionStart-start,selectionEnd-start,kind,lines[0].includes('[')?source.value:undefined);
            if(this.foundLink){
                const found=this.foundLink;
                return {...found,kind,start:found.start+start,end:found.end+start,
                    labelStart:found.labelStart+start,labelEnd:found.labelEnd+start,mode:'markdown'};
            }
            return {mode:'markdown',kind,start:selectionStart,end:selectionEnd,labelStart:selectionStart,labelEnd:selectionEnd};
        }
        const selection=window.getSelection();
        if(!selection?.rangeCount||!this.editor.contains(selection.anchorNode)||!this.editor.contains(selection.focusNode))return null;
        if(kind==='image'){
            const range=selection.getRangeAt(0).cloneRange();
            const image=range.startContainer===range.endContainer&&range.endOffset===range.startOffset+1
                ? range.startContainer.childNodes[range.startOffset] : null;
            if(image?.nodeName==='IMG'){
                return {mode:'rich',kind,range,anchor:image,url:image.getAttribute('src'),alt:image.getAttribute('alt')??'',title:image.getAttribute('title')};
            }
            return {mode:'rich',kind,range,alt:range.toString().replace(/\s+/g,' ').trim()};
        }
        const anchor=node=>(node.nodeType===1?node:node.parentElement)?.closest('a');
        const from=anchor(selection.anchorNode),to=anchor(selection.focusNode);
        if(from&&from===to){
            const range=document.createRange();range.selectNodeContents(from);
            return {mode:'rich',kind,range,url:from.getAttribute('href'),title:from.getAttribute('title')};
        }
        return {mode:'rich',kind,range:selection.getRangeAt(0).cloneRange()};
    }

    updateLink() {
        if(!this.linkPanel||!this.linkPanel.hidden)return;
        this.linkButton.setAttribute('aria-pressed',String(this.linkContext('link')?.url!=null));
        this.imageButton.setAttribute('aria-pressed',String(this.linkContext('image')?.url!=null));
    }

    openLinkPanel(kind='link') {
        if(!this.linkPanel.hidden){
            const same=this.linkEdit?.kind===kind;this.closeLinkPanel(true);if(same)return;
        }
        let context=this.linkContext(kind);
        if(!context){(this.mode==='rich'?this.editor:this.sourceEditor).focus();context=this.linkContext(kind);}
        if(!context)return;
        context.generated=kind==='image'||(context.mode==='rich'?context.range.collapsed:context.start===context.end);
        context.existingImage=kind==='image'&&context.url!=null;
        context.originalValue=this.value;context.steps=0;
        if(context.mode==='markdown'){
            context.label=this.sourceEditor.value.slice(context.labelStart,context.labelEnd);
            if(kind==='image'&&!context.existingImage)context.label=context.label.replace(/[\[\]]/g,'\\$&');
            context.originalSelection=[this.sourceEditor.selectionStart,this.sourceEditor.selectionEnd];
        }else context.originalRange=context.range.cloneRange();
        this.linkEdit=context;
        this.linkURL.value=context.url??'';
        this.linkPanel.querySelector('[data-markdown-link-error]').textContent='';
        this.linkPanel.setAttribute('aria-label',kind==='image'?'Edit image':'Edit link');
        this.linkURL.setAttribute('aria-label',kind==='image'?'Image URL':'Link URL');
        this.linkPanel.hidden=false;(kind==='image'?this.imageButton:this.linkButton).setAttribute('aria-expanded','true');
        this.linkURL.focus();this.linkURL.select();
    }

    closeLinkPanel(restore) {
        const edit=this.linkEdit;
        this.linkPanel.hidden=true;this.linkEdit=null;this.linkButton.setAttribute('aria-expanded','false');this.imageButton.setAttribute('aria-expanded','false');
        edit?.anchor?.removeAttribute('data-packdown-live-link');
        if(restore&&edit?.mode===this.mode){
            if(edit.mode==='rich'){
                this.editor.focus();const selection=window.getSelection();
                selection.removeAllRanges();
                if(edit.generated&&edit.anchor?.isConnected){
                    const range=document.createRange();
                    if(edit.existingImage)range.selectNode(edit.anchor);else{range.setStartAfter(edit.anchor);range.collapse(true);}
                    selection.addRange(range);
                }else selection.addRange(edit.range);
            }else{
                this.sourceEditor.focus();this.sourceEditor.setSelectionRange(edit.labelStart,edit.labelEnd);
            }
        }
        this.updateLink();
    }

    cancelLinkPanel() {
        const edit=this.linkEdit;
        if(!edit)return;
        edit.updating=true;
        // Undo only native transactions initiated by this panel. Do not
        // undo earlier document edits or canonicalize untouched source.
        const content=edit.mode==='rich'?this.editor:this.sourceEditor;
        content.focus();
        for(let i=0;i<edit.steps&&this.value!==edit.originalValue;i++){
            if(!document.execCommand('undo',false,''))break;
        }
        if(this.value!==edit.originalValue){
            // A browser may coalesce its undo transactions differently.
            // In that case restore the exact source snapshot.
            if(edit.mode==='markdown'){
                this.sourceEditor.value=edit.originalValue;
                this.sourceEditor.dispatchEvent(new Event('input',{bubbles:true}));
            }else{
                this.mountEditor(this.root,{source:edit.originalValue,theme:this.getAttribute('render-theme')||'',force:true});
                this.dispatchEvent(new Event('input',{bubbles:true}));
            }
        }
        this.closeLinkPanel(false);content.focus();
        if(edit.mode==='markdown')content.setSelectionRange(...edit.originalSelection);
        else if(this.editor.contains(edit.originalRange.startContainer)&&this.editor.contains(edit.originalRange.endContainer)){
            const selection=window.getSelection();selection.removeAllRanges();selection.addRange(edit.originalRange);
        }
        this.updateLink();
    }

    applyLink() {
        const edit=this.linkEdit;
        if(!edit||edit.updating||edit.mode!==this.mode||this.hasAttribute('readonly')||this.hasAttribute('disabled'))return;
        const url=this.linkURL.value.trim(),remove=!url;
        const error=this.linkPanel.querySelector('[data-markdown-link-error]');
        if(!remove&&!(edit.kind==='image'?this.root.packdownSafeImageURL?.(url):this.root.packdownSafeURL?.(url))){
            error.textContent='Enter a safe URL.';return;
        }
        error.textContent='';
        if((edit.url??'')===url)return;
        const from=this.linkURL.selectionStart,to=this.linkURL.selectionEnd,before=this.value;
        edit.updating=true;
        if(edit.mode==='rich'){
            this.editor.focus();
            const selection=window.getSelection();
            selection.removeAllRanges();selection.addRange(edit.range);
            if(edit.generated){
                if(edit.anchor?.isConnected){
                    const range=document.createRange();range.selectNode(edit.anchor);
                    selection.removeAllRanges();selection.addRange(range);
                }
                if(remove){
                    document.execCommand('delete',false,'');edit.anchor=null;
                }else{
                    // The template is inert; do not assign a URL to a
                    // detached image (which could start an extra fetch).
                    const template=document.createElement('template');
                    const anchor=template.content.ownerDocument.createElement(edit.kind==='image'?'img':'a');
                    if(edit.kind==='image'){
                        anchor.setAttribute('alt',edit.alt??'');
                        if(edit.title!=null)anchor.setAttribute('title',edit.title);
                        anchor.setAttribute('loading','lazy');anchor.setAttribute('referrerpolicy','no-referrer');
                        anchor.setAttribute('src',url);
                    }else{anchor.setAttribute('href',url);anchor.textContent=url;}
                    anchor.dataset.packdownLiveLink='';
                    document.execCommand('insertHTML',false,anchor.outerHTML);
                    edit.anchor=this.editor.querySelector('[data-packdown-live-link]');
                }
            }else{
                document.execCommand(remove?'unlink':'createLink',false,remove?'':url);
            }
            if(selection.rangeCount){
                edit.range=selection.getRangeAt(0).cloneRange();
                if(!remove&&!edit.generated){
                    const anchor=node=>(node?.nodeType===1?node:node?.parentElement)?.closest('a');
                    const a=anchor(selection.anchorNode),b=anchor(selection.focusNode);
                    if(a&&a===b){
                        edit.range.selectNodeContents(a);
                        if(edit.title!=null&&a.getAttribute('title')!==edit.title){
                            a.setAttribute('title',edit.title);
                            this.editor.dispatchEvent(new Event('input',{bubbles:true}));
                        }
                    }
                }
            }
        }else{
            const label=edit.kind==='image'?edit.label:edit.generated?(remove?'':url.replace(/[\[\]]/g,'\\$&')):edit.label;
            const visible=remove&&edit.kind==='image'?(edit.existingImage?'':label):remove&&edit.automatic?label.replace(/^(https?):/i,'$1\\:'):label;
            const destination=url.replace(/[()<>]/g,'\\$&');
            const title=edit.title==null?'':' "'+edit.title.replace(/[\\"]/g,'\\$&')+'"';
            const text=remove?visible:(edit.kind==='image'?'![':'[')+label+']('+destination+title+')';
            const first=edit.start+(remove?0:edit.kind==='image'?2:1),last=first+(remove?visible.length:label.length);
            this.replaceSourceLines(edit.start,edit.end,text,first,last);
            edit.end=edit.start+text.length;edit.labelStart=first;edit.labelEnd=last;
        }
        if(this.value!==before)edit.steps++;
        edit.url=remove?null:url;
        (edit.kind==='image'?this.imageButton:this.linkButton).setAttribute('aria-pressed',String(!remove));
        this.linkURL.focus();this.linkURL.setSelectionRange(from,to);
        edit.updating=false;
    }

    afterLink() {
        const selection=window.getSelection();
        if(!selection?.isCollapsed||!selection.anchorNode)return;
        const node=selection.anchorNode;
        const anchor=(node.nodeType===1?node:node.parentElement)?.closest('a');
        if(anchor&&this.editor.contains(anchor)){
            const range=document.createRange();range.setStartAfter(anchor);range.collapse(true);
            selection.removeAllRanges();selection.addRange(range);
        }
    }

    codeText(node) {
        if(node.nodeType===3)return node.nodeValue??'';
        if(node.nodeName==='BR')return node.hasAttribute('data-packdown-code-placeholder')?'':'\n';
        let text='';
        for(const child of node.childNodes){
            const block=child.nodeName==='DIV'||child.nodeName==='P';
            if(block&&text&&!text.endsWith('\n'))text+='\n';
            text+=this.codeText(child);
            if(block&&child.nextSibling&&!text.endsWith('\n'))text+='\n';
        }
        return text;
    }

    codeIndent(text) {
        let columns=0;
        for(const char of text){
            if(char===' ')columns++;
            else if(char==='\t')columns+=4-columns%4;
            else break;
        }
        return columns;
    }

    codeMarkup(text) {
        const container=document.createElement('div');
        const lines=text.split('\n');
        for(let i=0;i<lines.length;i++){
            const span=document.createElement('span');span.className='packdown-code-line';
            const indent=this.codeIndent(lines[i]);
            if(indent)span.style.setProperty('--packdown-indent',indent);
            span.textContent=lines[i]+(i<lines.length-1?'\n':'');
            if(!span.textContent){
                const br=document.createElement('br');br.dataset.packdownCodePlaceholder='';span.append(br);
            }
            container.append(span);
        }
        return container.innerHTML;
    }

    prepareCode() {
        for(const code of this.editor.querySelectorAll('pre > code')){
            // Isolate native editing to the code block: replacing all of its
            // text must never delete the surrounding document or its PRE.
            code.closest('pre').contentEditable='false';
            code.contentEditable=this.editor.contentEditable;
            code.spellcheck=false;
            if(globalThis.CSS?.highlights&&globalThis.Highlight){
                for(const mark of code.querySelectorAll('.packdown-code-string,.packdown-code-number'))mark.replaceWith(...mark.childNodes);
            }
            if(!code.childNodes.length)code.innerHTML=this.codeMarkup('');
            else if(this.codeText(code).endsWith('\n')&&!code.querySelector('[data-packdown-code-placeholder]')){
                code.insertAdjacentHTML('beforeend',this.codeMarkup(''));
            }
            const pre=code.closest('pre');
            if(!pre.nextElementSibling)this.ensureCodeExit(pre);
        }
        this.refreshCode();
    }

    refreshCode() {
        const ranges={string:[],number:[]};
        for(const p of this.editor.querySelectorAll('p[data-packdown-code-exit]')){
            if(p.textContent||p.querySelector('img,hr,ul,ol,pre,blockquote'))p.removeAttribute('data-packdown-code-exit');
        }
        for(const code of this.editor.querySelectorAll('pre > code')){
            code.contentEditable=this.editor.contentEditable;
            for(const line of code.querySelectorAll('.packdown-code-line')){
                const indent=this.codeIndent(line.textContent);
                if(indent)line.style.setProperty('--packdown-indent',indent);
                else line.style.removeProperty('--packdown-indent');
            }
            if(!globalThis.CSS?.highlights||!globalThis.Highlight||!this.root.packdownCodeTokens)continue;
            const text=this.codeText(code);
            this.codeTokenRanges=[];
            this.root.packdownCodeTokens(this.root,text);
            for(const token of this.codeTokenRanges){
                const a=this.codePoint(code,token.start),b=this.codePoint(code,token.end);
                if(a&&b){const range=document.createRange();range.setStart(...a);range.setEnd(...b);ranges[token.kind].push(range);}
            }
        }
        codeHighlights.set(this,ranges);publishCodeHighlights();
    }

    codePoint(code,offset) {
        const walker=document.createTreeWalker(code,NodeFilter.SHOW_TEXT);
        let node,remaining=offset,last=null;
        while(node=walker.nextNode()){
            last=node;
            if(remaining<node.length)return [node,remaining];
            remaining-=node.length;
        }
        const placeholder=[...code.querySelectorAll('[data-packdown-code-placeholder]')].at(-1);
        if(remaining===0&&placeholder&&(!last||last.data.endsWith('\n')))return [placeholder.parentNode,0];
        if(last)return [last,last.length];
        const line=code.querySelector('.packdown-code-line')??code;
        return [line,0];
    }

    codeSelection() {
        const selection=window.getSelection();
        if(!selection?.rangeCount)return null;
        const range=selection.getRangeAt(0),closest=node=>(node.nodeType===1?node:node.parentElement)?.closest('pre > code');
        const code=closest(range.startContainer);
        if(!code||code!==closest(range.endContainer)||!this.editor.contains(code))return null;
        const offset=(node,position)=>{
            const before=document.createRange();before.selectNodeContents(code);before.setEnd(node,position);
            return this.codeText(before.cloneContents()).length;
        };
        return {code,text:this.codeText(code),start:offset(range.startContainer,range.startOffset),end:offset(range.endContainer,range.endOffset)};
    }

    replaceCodeSelection(context,text,start=context.start,end=context.end,caret=start+text.length) {
        const {code}=context;
        const value=context.text.slice(0,start)+text+context.text.slice(end);
        const selection=window.getSelection(),range=document.createRange();
        code.focus();
        range.selectNodeContents(code);selection.removeAllRanges();selection.addRange(range);
        // One native undo transaction. Chromium can keep the original
        // inline wrapper; CSS treats a wrapper of line spans as transparent.
        document.execCommand('insertHTML',false,this.codeMarkup(value));
        if(code.isConnected)selection.collapse(...this.codePoint(code,caret));
        this.refreshCode();
        return code;
    }

    ensureCodeExit(pre) {
        if(pre.nextElementSibling?.tagName==='P')return pre.nextElementSibling;
        const p=document.createElement('p');p.dataset.packdownCodeExit='';
        p.append(document.createElement('br'));pre.after(p);return p;
    }

    codeKey(event) {
        const context=this.codeSelection();
        if(!context)return false;
        const {code,text,start,end}=context;
        if(event.key==='Tab'){
            event.preventDefault();
            if(event.shiftKey){
                const lineStart=text.lastIndexOf('\n',start-1)+1;
                const leading=/^(?:\t| {1,4})/.exec(text.slice(lineStart));
                if(leading)this.replaceCodeSelection(context,'',lineStart,lineStart+leading[0].length,Math.max(lineStart,start-leading[0].length));
            }else this.replaceCodeSelection(context,'\t');
            return true;
        }
        if(event.key==='Enter'){
            event.preventDefault();
            const lineStart=text.lastIndexOf('\n',start-1)+1;
            let lineEnd=text.indexOf('\n',start);if(lineEnd<0)lineEnd=text.length;
            if(start===end&&/^ {0,3}(?:\x60{3,}|~{3,})[ \t]*$/.test(text.slice(lineStart,lineEnd))&&!text.slice(lineEnd).trim()){
                const actual=this.replaceCodeSelection(context,'',lineStart,text.length,lineStart);
                const pre=actual.closest('pre'),selection=window.getSelection(),range=document.createRange();
                this.editor.focus();
                range.selectNodeContents(this.ensureCodeExit(pre));range.collapse(true);
                selection.removeAllRanges();selection.addRange(range);
                return true;
            }
            this.replaceCodeSelection(context,'\n');
            return true;
        }
        if(event.key==='Backspace'||event.key==='Delete'){
            const from=start===end&&event.key==='Backspace'?Math.max(0,start-1):start;
            const to=start===end&&event.key==='Delete'?Math.min(text.length,end+1):end;
            if(text.slice(from,to).includes('\n')){
                event.preventDefault();this.replaceCodeSelection(context,'',from,to,from);return true;
            }
        }
        return false;
    }

    pasteCode(text) {
        const context=this.codeSelection();
        if(!context)return false;
        this.replaceCodeSelection(context,text.replace(/\r\n|\r/g,'\n'));return true;
    }

    copyCode(event) {
        const context=this.codeSelection();
        if(!context||context.start===context.end||!event.clipboardData)return;
        event.preventDefault();event.clipboardData.setData('text/plain',context.text.slice(context.start,context.end));
    }

    focusNewCode() {
        const pre=this.editor.querySelector('pre[data-packdown-new-code]');
        if(!pre)return;
        pre.removeAttribute('data-packdown-new-code');
        this.prepareCode();
        const code=pre.querySelector('code');
        if(code){code.focus();window.getSelection().collapse(...this.codePoint(code,0));}
    }

    afterInlineCode() {
        const selection=window.getSelection();
        const caret=this.editor.querySelector('[data-packdown-new-inline-caret]');
        if(caret){
            caret.removeAttribute('data-packdown-new-inline-caret');
            selection.collapse(caret.firstChild,caret.firstChild.length);return;
        }
        const node=selection?.anchorNode;
        const code=(node?.nodeType===1?node:node?.parentElement)?.closest('code');
        if(code&&!code.closest('pre')){
            const range=document.createRange();range.setStartAfter(code);range.collapse(true);
            selection.removeAllRanges();selection.addRange(range);
        }
    }

    normalizeQuotes() {
        for(const quote of this.editor.querySelectorAll('blockquote[style]'))quote.removeAttribute('style');
    }

    emptyQuoteLine() {
        const node=window.getSelection()?.anchorNode;
        const block=(node?.nodeType===1?node:node?.parentElement)?.closest('p,div,blockquote');
        return !!block && !block.textContent.trim() && !block.querySelector('blockquote,ul,ol,hr,input');
    }

    taskBox(item) {
        return [...item.querySelectorAll('input[data-packdown-task]')].find(box=>box.closest('li')===item)??null;
    }

    selectedItems() {
        const selection=window.getSelection();
        if(!selection?.rangeCount || !this.editor.contains(selection.anchorNode))return [];
        const range=selection.getRangeAt(0);
        const closest=node=>(node.nodeType===1?node:node.parentElement)?.closest('li');
        const first=closest(selection.anchorNode),last=closest(selection.focusNode);
        if(first===last)return first?[first]:[];
        return [...this.editor.querySelectorAll('li')].filter(item=>range.intersectsNode(item)&&
            (item===first||item===last||![...item.querySelectorAll('li')].some(child=>range.intersectsNode(child))));
    }

    setTask(item,checked) {
        if(!item)return;
        let box=this.taskBox(item);
        if(checked==null){box?.remove();return;}
        if(!box){
            box=document.createElement('input');
            box.type='checkbox';box.dataset.packdownTask='';box.contentEditable='false';
            box.setAttribute('aria-label','Complete task');
            const paragraph=item.firstElementChild?.tagName==='P'?item.firstElementChild:item;
            const selection=window.getSelection();
            const atStart=selection?.isCollapsed && selection.anchorNode===paragraph && selection.anchorOffset===0;
            paragraph.prepend(box);
            if(atStart)selection.collapse(paragraph,1);
        }
        box.checked=checked;
        box.toggleAttribute('checked',checked);
        box.disabled=this.editor.contentEditable!=='true';
    }

    toggleTaskBox(box) {
        const selection=window.getSelection();
        const saved=selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
        const range=document.createRange();
        range.selectNode(box);
        const checked=box.checked; // click's tentative native state
        const replacement=box.cloneNode();
        replacement.toggleAttribute('checked',checked);
        this.editor.focus();
        selection.removeAllRanges();selection.addRange(range);
        document.execCommand('insertHTML',false,replacement.outerHTML);
        if(box.isConnected){
            // Some browsers do not replace non-editable inline controls.
            // Complete the toggle after the cancelled native click restores its state.
            queueMicrotask(()=>{
                box.checked=checked;box.toggleAttribute('checked',checked);
                box.dispatchEvent(new Event('input',{bubbles:true}));
            });
        }
        if(saved&&this.editor.contains(saved.startContainer)&&this.editor.contains(saved.endContainer)){
            selection.removeAllRanges();selection.addRange(saved);
        }
        document.dispatchEvent(new Event('selectionchange'));
    }

    cleanTasks() {
        for(const box of this.editor.querySelectorAll('input[data-packdown-task]')){
            if(!box.closest('li'))box.remove();
            else box.disabled=this.editor.contentEditable!=='true';
        }
    }

    // The commands are independent of the list-type switch. Other block
    // types can supply their own capabilities as their syntax is added.
    updateIndent(available,increase,decrease) {
        this.indentState={available,increase,decrease};
        for(const [action,enabled] of [['indent',increase],['outdent',decrease]]){
            const button=this.root.querySelector('[data-markdown-action='+action+']');
            button.inert=!available;
            button.disabled=!enabled||this.hasAttribute('disabled')||this.hasAttribute('readonly');
        }
    }

    sourceLines() {
        const {value,selectionStart,selectionEnd}=this.sourceEditor;
        const start=selectionStart===0?0:value.lastIndexOf('\n',selectionStart-1)+1;
        const last=Math.max(selectionStart,selectionEnd-1);
        const next=value.indexOf('\n',last);
        const end=next<0?value.length:next;
        const lines=value.slice(start,end).split('\n');
        return {start,end,lines,selectionStart,selectionEnd};
    }


    // Shared heading commands for the toolbar and host applications.
    // Markdown mode edits the affected source lines in a native undo transaction.
    sourceFence() {
        const {value,selectionStart:start}=this.sourceEditor;
        let opening=null;
        for(const match of value.matchAll(/^ {0,3}(`{3,}|~{3,})([^\n]*)$/gm)){
            if(opening&&match[1][0]===opening[1][0]&&match[1].length>=opening[1].length&&!match[2].trim()){
                const end=match.index+match[0].length;
                if(start>=opening.index&&start<=end){
                    const bodyStart=opening.index+opening[0].length+1;
                    return {start:opening.index,end,bodyStart,text:value.slice(bodyStart,Math.max(bodyStart,match.index-1))};
                }
                opening=null;
            }else if(!opening){
                if(match.index>start)return null;
                opening=match;
            }
        }
        if(opening&&start>=opening.index){
            const bodyStart=Math.min(value.length,opening.index+opening[0].length+1);
            return {start:opening.index,end:value.length,bodyStart,text:value.slice(bodyStart)};
        }
        return null;
    }

    sourceHeadingContext() {
        const field=this.sourceEditor, context=this.sourceLines(),value=field.value;
        const parse=line=>{
            const quote=this.sourceQuoteMarker(line)?.[0]??'';
            const rest=line.slice(quote.length);
            const marker=/^( {0,3})(#{1,6})(?:[ \t]+|$)/.exec(rest);
            const indent=marker?.[1]??(/^ {0,3}/.exec(rest)[0]);
            const prefix=quote+indent;
            return {prefix,level:marker?.[2].length??0,
                body:marker?rest.slice(marker[0].length).replace(/[ \t]+#+[ \t]*$/,''):rest.slice(indent.length),
                oldPrefix:quote.length+(marker?.[0].length??indent.length),
                allowed:!this.sourceListMarker(rest)&&!/^ {0,3}(?:\||`{3,}|~{3,})/.test(rest)&&!/^ {4}|^\t/.test(rest)};
        };
        const underline=line=>/^ {0,3}(=+|-+)[ \t]*$/.exec(line);
        let {start,end,lines}=context;
        let setext=0;
        // Recognize Setext when the caret is in its title or on its underline.
        if(lines.length===1){
            const current=parse(lines[0]),nextEnd=value.indexOf('\n',end+1);
            const adjacentEnd=nextEnd<0?value.length:nextEnd;
            const next=end<value.length?value.slice(end+1,adjacentEnd):'';
            const marker=underline(next);
            if(marker&&current.allowed&&current.body.trim()&&!current.level&&!underline(lines[0])&&!current.prefix.includes('>')){
                setext=marker[1][0]==='='?1:2;end=adjacentEnd;
            }else if(underline(lines[0])&&start>0){
                const previousStart=value.lastIndexOf('\n',start-2)+1;
                const previous=value.slice(previousStart,start-1),parsed=parse(previous);
                if(parsed.allowed&&parsed.body.trim()&&!parsed.level&&!underline(previous)&&!parsed.prefix.includes('>')){
                    setext=lines[0].trim()[0]==='='?1:2;start=previousStart;lines=[previous];
                }
            }
        }
        const records=lines.map(parse);
        const level=setext||(records.every(record=>record.level===records[0].level)?records[0].level:0);
        return {...context,start,end,lines,records,level,
            available:!field.disabled&&!field.readOnly&&!this.sourceFence()&&records.every(record=>record.allowed)};
    }

    headingContext() {
        if(this.hasAttribute('disabled')||this.hasAttribute('readonly'))return {available:false,level:0};
        if(this.mode==='markdown')return this.sourceHeadingContext();
        const selection=window.getSelection();
        if(this.editor.contentEditable!=='true')return {available:false,level:0};
        if(!selection?.rangeCount||!this.editor.contains(selection.anchorNode)||!this.editor.contains(selection.focusNode))
            return {available:true,level:0};
        const element=node=>node.nodeType===1?node:node.parentElement;
        const from=element(selection.anchorNode),to=element(selection.focusNode);
        if(from?.closest('li,pre,table')||to?.closest('li,pre,table'))return {available:false,level:0};
        const level=node=>Number(node?.closest('h1,h2,h3,h4,h5,h6')?.tagName.slice(1))||0;
        return {available:true,level:level(from)===level(to)?level(from):0};
    }

    updateHeadingContext() {
        if(!this.headingButton||!this.headingSwitch)return;
        const {available,level}=this.headingContext();
        const focused=this.root.contains(document.activeElement);
        const active=available&&focused&&level>0;
        const displayed=active?level:2;
        this.headingButton.disabled=!available;
        this.headingButton.setAttribute('aria-pressed',String(active));
        this.headingButton.setAttribute('aria-label',active?'Remove heading '+level:'Heading 2');
        if(this.headingButton.dataset.headingLevel!==String(displayed)){
            this.headingButton.dataset.headingLevel=String(displayed);
            this.headingButton.replaceChildren(headingIcon(displayed));
        }
        this.headingTools.toggleAttribute('data-active',active);
        this.headingTools.inert=!active||this.root.querySelector('[data-markdown-menu]').hidden;
        this.headingSwitch.disabled=!available;
        this.headingSwitch.value=active?String(level):'';
        if(active)this.headingSwitch.style.setProperty('--markdown-heading-index',String(level-1));
    }

    applyHeading(level) {
        if(!Number.isInteger(level)||level<0||level>6)return;
        const context=this.headingContext();
        if(!context.available)return;
        if(context.level===level)return;
        if(this.mode==='markdown'){
            const {start,end,records,lines,selectionStart,selectionEnd}=context;
            const marker=level?'#'.repeat(level)+' ':'';
            const edited=records.map(record=>record.prefix+marker+record.body);
            const text=edited.join('\n');
            const offset=(position,index)=>{
                const previousOld=lines.slice(0,index).reduce((n,line)=>n+line.length+1,0);
                const previousNew=edited.slice(0,index).reduce((n,line)=>n+line.length+1,0);
                const record=records[index];
                const bodyOffset=Math.max(0,Math.min(record.body.length,position-start-previousOld-record.oldPrefix));
                return start+previousNew+record.prefix.length+marker.length+bodyOffset;
            };
            this.replaceSourceLines(start,end,text,offset(selectionStart,0),
                selectionStart===selectionEnd?offset(selectionStart,0):offset(selectionEnd,records.length-1));
        }else{
            const selection=window.getSelection();
            const range=selection?.rangeCount&&this.editor.contains(selection.anchorNode)&&this.editor.contains(selection.focusNode)
                ? selection.getRangeAt(0).cloneRange():null;
            this.editor.focus();
            if(range){selection.removeAllRanges();selection.addRange(range);}
            else if(!selection.rangeCount||!this.editor.contains(selection.anchorNode)){
                const atEnd=document.createRange();atEnd.selectNodeContents(this.editor);atEnd.collapse(false);
                selection.removeAllRanges();selection.addRange(atEnd);
            }
            document.execCommand('formatBlock',false,level?'h'+level:'p');
            this.updateHeadingContext();
        }
    }

    sourceListMarker(line) {
        return /^(\s*)(?:(\d{1,9})([.)])|([-+*]))(?:[ \t]+|$)/.exec(line);
    }

    sourceTask(line,marker) {
        return marker&&/^\[([ xX\t])\](?:[ \t]+|$)/.exec(line.slice(marker[0].length));
    }

    syncSourceList() {
        const kinds=this.sourceLines().lines.map(line=>{
            const marker=this.sourceListMarker(line);
            return marker?(this.sourceTask(line,marker)?'task':marker[2]?'ordered':'unordered'):'none';
        });
        this.updateList(kinds.every(kind=>kind===kinds[0])?kinds[0]:'none');
        const {start,lines}=this.sourceLines(), marker=this.sourceListMarker(lines[0]);
        const previous=marker?this.previousSourceMarker(start,marker[1].length):null;
        const quoted=!!this.sourceQuoteMarker(lines[0]);
        this.updateIndent(!!marker||quoted,quoted||!!marker&&previous?.[1].length===marker[1].length,!!marker||quoted);
    }

    replaceSourceLines(start,end,text,first,last=first) {
        const source=this.sourceEditor;
        if(source.disabled||source.readOnly)return;
        source.focus();source.setSelectionRange(start,end);
        const before=source.value;
        document.execCommand('insertText',false,text);
        if(source.value===before)source.setRangeText(text,start,end,'end');
        source.setSelectionRange(first,last);
        if(this.output.value!==source.value)source.dispatchEvent(new Event('input',{bubbles:true}));
        this.syncSourceFormats();
    }

    applySourceList(kind) {
        const {start,end,lines,selectionStart,selectionEnd}=this.sourceLines();
        let number=1, firstDelta=0;
        let edited=lines.map((line,i)=>{
            const marker=this.sourceListMarker(line), indent=marker?.[1]??(/^\s*/.exec(line)[0]);
            const task=this.sourceTask(line,marker);
            const body=line.slice((marker?.[0].length??indent.length)+(task?.[0].length??0));
            // Preserve an existing ordered list's first number on conversion.
            if(i===0&&kind==='ordered'&&marker?.[2])number=+marker[2];
            const prefix=kind==='ordered'?(number++)+'. ':kind==='unordered'?'- ':kind==='task'?'- [ ] ':'';
            const result=indent+prefix+body;
            const delta=result.length-line.length;
            if(i===0)firstDelta=delta;
            return result;
        }).join('\n');
        // A bare line immediately after a list item is a lazy continuation,
        // not an independent paragraph. Separate removed items from siblings.
        let beforeGap='',afterGap='';
        if(kind==='none'&&lines.some(line=>this.sourceListMarker(line))){
            const value=this.sourceEditor.value;
            if(start>0&&value.slice(0,start-1).split('\n').at(-1)?.trim())beforeGap='\n';
            if(end<value.length&&value.slice(end+1).split('\n')[0]?.trim())afterGap='\n';
        }
        edited=beforeGap+edited+afterGap;
        const first=Math.max(start+beforeGap.length,selectionStart+firstDelta+beforeGap.length);
        this.replaceSourceLines(start,end,edited,first,
            selectionStart===selectionEnd?first:Math.max(first,selectionEnd+edited.length-(end-start)-afterGap.length));
    }

    previousSourceMarker(start,indent,parentOnly=false) {
        const lines=this.sourceEditor.value.slice(0,start).split('\n');
        for(let i=lines.length-1;i>=0;i--){
            const line=lines[i], marker=this.sourceListMarker(line);
            if(marker){
                if(marker[1].length<indent||(!parentOnly&&marker[1].length===indent))return marker;
            } else if(line.trim() && /^\s*/.exec(line)[0].length<indent) break;
        }
        return null;
    }

    sourceQuoteMarker(line) {
        return /^(?: {0,3}>[ \t]?)+/.exec(line);
    }

    sourceQuoteKey(event) {
        const {start,end,lines,selectionStart,selectionEnd}=this.sourceLines();
        const quote=this.sourceQuoteMarker(lines[0]);
        if(!quote||this.sourceEditor.readOnly||this.sourceEditor.disabled)return false;
        if(event.key==='Tab'){
            event.preventDefault();this.changeSourceIndent(event.shiftKey);return true;
        }
        if(event.key==='Enter'&&selectionStart===selectionEnd&&lines.length===1){
            event.preventDefault();
            const prefix=quote[0],body=lines[0].slice(prefix.length);
            if(!body.trim()&&!event.shiftKey){
                const next=prefix.replace(/^ {0,3}>[ \t]?/,'');
                this.replaceSourceLines(start,end,next,start+next.length);
            }else{
                const next=(event.shiftKey?'  ':'')+'\n'+prefix;
                this.replaceSourceLines(selectionStart,selectionEnd,next,selectionStart+next.length);
            }
            return true;
        }
        return false;
    }

    sourceListKey(event) {
        const {start,end,lines,selectionStart,selectionEnd}=this.sourceLines();
        const marker=this.sourceListMarker(lines[0]);
        if(!marker||this.sourceEditor.readOnly||this.sourceEditor.disabled)return false;
        if(event.key==='Enter'&&selectionStart===selectionEnd&&lines.length===1){
            event.preventDefault();
            const task=this.sourceTask(lines[0],marker);
            const body=lines[0].slice(marker[0].length+(task?.[0].length??0)), indent=marker[1];
            if(!body.trim()&&!event.shiftKey){
                const parent=this.previousSourceMarker(start,indent.length,true);
                const prefix=parent?parent[1]+(parent[2]?(+parent[2]+1)+parent[3]:parent[4])+' '+(this.sourceTask(parent.input,parent)?'[ ] ':''):'';
                this.replaceSourceLines(start,end,prefix,start+prefix.length);
            } else {
                const prefix=event.shiftKey?'  \n'+' '.repeat(marker[0].length):
                    '\n'+indent+(marker[2]?(+marker[2]+1)+marker[3]:marker[4])+' '+(task?'[ ] ':'');
                this.replaceSourceLines(selectionStart,selectionEnd,prefix,selectionStart+prefix.length);
            }
            return true;
        }
        if(event.key==='Tab'){
            event.preventDefault();
            this.changeSourceIndent(event.shiftKey);
            return true;
        }
        return false;
    }

    changeSourceIndent(decrease) {
        const {start,end,lines,selectionStart,selectionEnd}=this.sourceLines();
        const marker=this.sourceListMarker(lines[0]);
        if(this.sourceEditor.readOnly||this.sourceEditor.disabled)return;
        if(this.sourceQuoteMarker(lines[0])){
            const changed=lines.map(line=>decrease?line.replace(/^ {0,3}>[ \t]?/,''):'> '+line);
            const edited=changed.join('\n'),first=changed[0].length-lines[0].length;
            const from=Math.max(start,selectionStart+first);
            this.replaceSourceLines(start,end,edited,from,selectionStart===selectionEnd?from:Math.max(from,selectionEnd+edited.length-(end-start)));
            return;
        }
        if(!marker)return;
        const indent=marker[1].length, previous=this.previousSourceMarker(start,indent,decrease);
        if(decrease&&indent===0){this.applySourceList('none');return;}
        if(!decrease&&(!previous||previous[1].length!==indent))return;
        const width=decrease?Math.min(indent,indent-(previous?.[1].length??0)):
            previous[0].length-previous[1].length;
        const changed=lines.map(line=>decrease?line.slice(Math.min(width,/^ */.exec(line)[0].length)):' '.repeat(width)+line);
        const edited=changed.join('\n'), first=changed[0].length-lines[0].length;
        const from=Math.max(start,selectionStart+first);
        this.replaceSourceLines(start,end,edited,from,
            selectionStart===selectionEnd?from:Math.max(from,selectionEnd+edited.length-(end-start)));
    }

    sourceFormatEdit(action) {
        const source = this.sourceEditor;
        const {value,selectionStart:start,selectionEnd:end} = source;
        let from=start, to=end, selected=value.slice(start,end);
        const styles = new Set();
        const markers = [['***',['bold','italic']],['___',['bold','italic']],
            ['**',['bold']],['__',['bold']],['~~',['strikeThrough']],['*',['italic']],['_',['italic']]];
        // Peel complete matching wrappers around or inside the selection.
        for (;;) {
            let matched = false;
            for (const [marker,formats] of markers) {
                const n = marker.length;
                if (formats.some(format=>styles.has(format))) continue;
                if (selected.length >= 2*n && selected.startsWith(marker) && selected.endsWith(marker)) {
                    selected = selected.slice(n,-n); matched = true;
                } else if (from >= n && value.slice(from-n,from) === marker && value.slice(to,to+n) === marker) {
                    from -= n; to += n; matched = true;
                }
                if (matched) { formats.forEach(format=>styles.add(format)); break; }
            }
            if (!matched) break;
        }
        const active = styles.has(action);
        if (active) styles.delete(action); else styles.add(action);
        const emphasis = (styles.has('bold') ? '**' : '') + (styles.has('italic') ? '*' : '');
        const strike = styles.has('strikeThrough') ? '~~' : '';
        const opening = strike+emphasis, closing = emphasis+strike;
        return {start:from,end:to,text:opening+selected+closing,
            selectionStart:from+opening.length,selectionEnd:from+opening.length+selected.length,active};
    }

    clearStrikeRetention() {
        this.strikeRetention = null;
        const button = this.root.querySelector('[data-markdown-action=strikeThrough]');
        if (button?.getAttribute('aria-pressed') === 'false') button.inert = true;
    }

    beginFormat(action, removing) {
        // Keep the control visible through the native input/selection events
        // caused by removing the style itself.
        this.strikeRetention = action === 'strikeThrough' && removing
            ? {mode:this.mode,pending:true} : null;
    }

    strikeSelection() {
        if (this.mode === 'markdown') {
            const source = this.sourceEditor;
            return document.activeElement === source
                ? [source,source.selectionStart,source.selectionEnd] : null;
        }
        const selection = window.getSelection();
        return document.activeElement === this.editor &&
            selection?.anchorNode && selection?.focusNode &&
            this.editor.contains(selection.anchorNode) && this.editor.contains(selection.focusNode)
            ? [selection.anchorNode,selection.anchorOffset,selection.focusNode,selection.focusOffset] : null;
    }

    endFormat() {
        if (!this.strikeRetention?.pending) return;
        const selection = this.strikeSelection();
        this.strikeRetention = selection ? {mode:this.mode,selection} : null;
    }

    keepStrikeSelection() {
        const retained = this.strikeRetention;
        if (!retained || retained.mode !== this.mode) return false;
        if (retained.pending) return true;
        const now = this.strikeSelection();
        const unchanged = now?.every((value,index)=>value===retained.selection[index]) ?? false;
        if (!unchanged) this.strikeRetention = null;
        return unchanged;
    }

    syncSourceFormats() {
        if (this.mode !== 'markdown') return;
        this.syncSourceList();
        this.updateLink();
        this.updateHeadingContext();
        for (const button of this.root.querySelectorAll('[data-markdown-formatting] > button')) {
            const command = button.dataset.markdownAction;
            if(command==='indent'||command==='outdent'||command==='link'||command==='image'||command==='table'||command==='heading')continue;
            const active = this.sourceFormatEdit(command).active;
            button.setAttribute('aria-pressed',String(active));
            if (command === 'strikeThrough') {
                const retained = this.keepStrikeSelection();
                button.inert = !active && !retained;
            }
        }
    }

    toggleSourceFormat(action) {
        const source = this.sourceEditor;
        if (source.disabled || source.readOnly) return;
        const edit = this.sourceFormatEdit(action);
        source.focus();
        this.beginFormat(action,edit.active);
        source.setSelectionRange(edit.start,edit.end);
        const before = source.value;
        document.execCommand('insertText',false,edit.text);
        if (source.value === before) source.setRangeText(edit.text,edit.start,edit.end,'end');
        source.setSelectionRange(edit.selectionStart,edit.selectionEnd);
        if (this.output.value !== source.value) source.dispatchEvent(new Event('input',{bubbles:true}));
        this.endFormat();
        this.syncSourceFormats();
    }

    selectedTableCell(){
        const selection=window.getSelection(),node=selection?.anchorNode,other=selection?.focusNode;
        if(!node||!other||!this.editor.contains(node)||!this.editor.contains(other))return null;
        const cell=(node.nodeType===1?node:node.parentElement)?.closest('td,th');
        const end=(other.nodeType===1?other:other.parentElement)?.closest('td,th');
        return cell&&end&&cell.closest('table')===end.closest('table')?cell:null;
    }

    prepareTables(){
        for(const cell of this.editor.querySelectorAll('td:empty,th:empty'))cell.append(document.createElement('br'));
    }

    focusTableCell(cell){
        if(!cell)return;
        this.editor.focus();
        const range=document.createRange();range.selectNodeContents(cell);range.collapse(true);
        const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
        this.updateTableContext();
    }

    updateTableContext(cell=this.selectedTableCell()){
        if(!this.tableTools)return;
        if(this.mode!=='rich'||this.editor.contentEditable!=='true'||!this.root.contains(document.activeElement))cell=null;
        else if(!cell&&this.tableTools.contains(document.activeElement)&&this.tableCell?.isConnected)cell=this.tableCell;
        this.tableCell=cell;
        this.tableTools.toggleAttribute('data-active',!!cell);
        this.tableTools.inert=!cell||this.root.querySelector('[data-markdown-menu]').hidden;
        this.tableButton.disabled=!!cell||this.hasAttribute('disabled')||this.hasAttribute('readonly');
        this.updateHeadingContext();
        const header=cell?.closest('table')?.rows[0]?.cells[0]?.tagName==='TH';
        for(const button of this.tableTools.querySelectorAll('button[aria-pressed]')){
            const action=button.dataset.tableOperation;
            button.setAttribute('aria-pressed',String(action==='header'?header:action.slice(6)===cell?.style.textAlign));
        }
    }

    openTable(){
        if(this.mode==='markdown'){
            const field=this.sourceEditor;if(field.readOnly||field.disabled)return;
            field.focus();const start=field.selectionStart,end=field.selectionEnd;
            const before=field.value.slice(0,start),after=field.value.slice(end);
            const prefix=before&&!before.endsWith('\n\n')?(before.endsWith('\n')?'\n':'\n\n'):'';
            const suffix=after&&!after.startsWith('\n\n')?(after.startsWith('\n')?'\n':'\n\n'):'';
            const value=prefix+'|  |  |\n|  |  |'+suffix;
            document.execCommand('insertText',false,value);
            if(this.output.value!==field.value)field.dispatchEvent(new Event('input',{bubbles:true}));
            field.setSelectionRange(start+prefix.length+2,start+prefix.length+2);return;
        }
        if(this.editor.contentEditable!=='true')return;
        if(this.selectedTableCell())return;
        this.editor.focus();
        const selection=window.getSelection();
        if(!selection.rangeCount||!this.editor.contains(selection.anchorNode)){
            const range=document.createRange();range.selectNodeContents(this.editor);range.collapse(false);
            selection.removeAllRanges();selection.addRange(range);
        }
        document.execCommand('insertHTML',false,'<table data-packdown-new-table><tbody><tr><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td></tr></tbody></table>');
        this.focusNewTable();
    }

    focusNewTable(){
        const table=this.editor.querySelector('[data-packdown-new-table]');
        if(table){table.removeAttribute('data-packdown-new-table');this.focusTableCell(table.rows[0].cells[0]);}
    }

    editTable(operation,alignment=''){
        const cell=this.selectedTableCell()??this.tableCell;
        if(!cell||!this.editor.contains(cell)||this.editor.contentEditable!=='true')return;
        const table=cell.closest('table'),rowIndex=cell.parentElement.rowIndex,column=cell.cellIndex;
        const copy=table.cloneNode(true),rows=Array.from(copy.rows);
        let focusRow=rowIndex,focusColumn=column;
        const blank=(tag,align)=>{const c=document.createElement(tag);c.style.textAlign=align;c.append(document.createElement('br'));return c;};
        const width=Math.max(...rows.map(row=>row.cells.length));
        const header=rows[0].cells[0]?.tagName==='TH';
        if(operation==='row'){
            const newRow=document.createElement('tr');
            for(let i=0;i<width;i++)newRow.append(blank('td',rows[0].cells[i]?.style.textAlign??''));
            if(header&&rowIndex===0){(copy.tBodies[0]??copy.createTBody()).prepend(newRow);}
            else rows[rowIndex].after(newRow);
            focusRow=rowIndex+1;
        }else if(operation==='column'){
            for(const [i,row] of rows.entries()){
                const c=blank(header&&i===0?'th':'td','');
                if(row.cells[column])row.cells[column].after(c);else row.append(c);
            }
            focusColumn=column+1;
        }else if(operation==='remove-row'){
            if(rows.length===1)operation='remove';
            else {rows[rowIndex].remove();focusRow=Math.min(rowIndex,rows.length-2);}
        }else if(operation==='remove-column'){
            if(width===1)operation='remove';
            else {for(const row of rows)row.cells[column]?.remove();focusColumn=Math.min(column,width-2);}
        }else if(operation==='header'){
            const first=rows[0],tag=header?'td':'th';
            for(const previous of Array.from(first.cells)){
                const next=document.createElement(tag);next.style.textAlign=previous.style.textAlign;next.innerHTML=previous.innerHTML;previous.replaceWith(next);
            }
            if(header){(copy.tBodies[0]??copy.createTBody()).prepend(first);copy.tHead?.remove();}
            else copy.createTHead().append(first);
        }else if(operation==='align'){
            for(const row of rows)if(row.cells[column])row.cells[column].style.textAlign=alignment;
        }
        this.editor.focus();
        const range=document.createRange();range.selectNode(table);
        const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
        copy.setAttribute('data-packdown-new-table','');
        document.execCommand('insertHTML',false,operation==='remove'?'<p><br></p>':copy.outerHTML);
        const replacement=this.editor.querySelector('[data-packdown-new-table]');
        if(replacement){replacement.removeAttribute('data-packdown-new-table');this.focusTableCell(replacement.rows[focusRow]?.cells[focusColumn]??replacement.rows[0]?.cells[0]);}
        else this.updateTableContext(null);
    }

    tableKey(event){
        const cell=this.selectedTableCell();
        if(!cell||!['Tab','Enter'].includes(event.key))return false;
        const table=cell.closest('table'),cells=Array.from(table.querySelectorAll('td,th'));
        if(event.key==='Tab'&&event.shiftKey&&cells[0]===cell)return false;
        event.preventDefault();
        if(event.key==='Enter'&&(event.metaKey||event.ctrlKey)){
            let next=table.nextElementSibling;
            if(!next){next=document.createElement('p');next.setAttribute('data-packdown-table-exit','');next.append(document.createElement('br'));table.after(next);}
            this.focusTableCell(next);return true;
        }
        const next=event.key==='Tab'?cells[cells.indexOf(cell)+(event.shiftKey?-1:1)]:table.rows[cell.parentElement.rowIndex+(event.shiftKey?-1:1)]?.cells[cell.cellIndex];
        if(next)this.focusTableCell(next);
        else if(!event.shiftKey){this.tableCell=cell;this.editTable('row');}
        return true;
    }

    pasteTable(text){
        if(!this.selectedTableCell())return false;
        document.execCommand('insertText',false,text.replace(/\r\n|[\r\n\t]/g,' '));return true;
    }

    setMode(mode, focus = true) {
        if (mode !== 'rich' && mode !== 'markdown') throw new RangeError('Invalid Markdown editor mode.');
        if (!this.active) { this.pendingMode = mode; return; }
        if (mode === this.mode) return;
        this.clearStrikeRetention();
        this.updateTableContext(null);
        if(this.linkPanel&&!this.linkPanel.hidden)this.closeLinkPanel(false);
        this.modeSwitch.value = mode;
        if (mode === 'markdown') {
            const selection = window.getSelection();
            this.richSelection = selection?.rangeCount &&
                this.editor.contains(selection.anchorNode) && this.editor.contains(selection.focusNode)
                ? selection.getRangeAt(0).cloneRange() : null;
            this.sourceAtOpen = this.value;
            this.sourceEditor.value = this.sourceAtOpen;
            this.root.dataset.editorMode = 'markdown';
            this.editor.hidden = true;
            this.sourceEditor.hidden = false;
            this.syncAttributes();
            if (focus) this.sourceEditor.focus();
            this.syncSourceFormats();
        } else {
            const changed = this.sourceEditor.value !== this.sourceAtOpen;
            this.root.dataset.editorMode = 'rich';
            this.updateList('none');
            this.updateIndent(false,false,false);
            for (const button of this.root.querySelectorAll('[data-markdown-formatting] > button')) {
                button.setAttribute('aria-pressed','false');
                if (button.dataset.markdownAction === 'strikeThrough') button.inert = true;
            }
            this.editor.hidden = false;
            this.sourceEditor.hidden = true;
            if (changed) {
                // The textarea already exported the value. Force the Swift
                // parser to refresh its DOM from the new source.
                this.mountEditor(this.root, {source:this.sourceEditor.value, theme:this.getAttribute('render-theme') || '', force:true});
                this.richSelection = null;
            }
            this.syncAttributes();
            if (focus) {
                this.editor.focus();
                const selection = window.getSelection();
                if (this.richSelection && this.editor.contains(this.richSelection.commonAncestorContainer)) {
                    selection.removeAllRanges();
                    selection.addRange(this.richSelection);
                } else {
                    const range = document.createRange();
                    range.selectNodeContents(this.editor);
                    range.collapse(false);
                    selection.removeAllRanges();
                    selection.addRange(range);
                }
            }
            this.richSelection = null;
        }
        this.syncAttributes();
    }

    attributeChangedCallback(name, oldValue, value) {
        if (!this.root) return;
        if (name === 'value' && oldValue !== value) this.value = value;
        this.syncAttributes();
    }

    syncAttributes() {
        const label = this.getAttribute('label') ?? 'Markdown';
        const name = this.getAttribute('name') ?? '';
        const disabled = this.hasAttribute('disabled');
        const readonly = this.hasAttribute('readonly');
        this.fallback.setAttribute('aria-label', label);
        this.fallback.name = this.active ? '' : name;
        this.fallback.disabled = disabled || Boolean(this.active);
        this.fallback.readOnly = readonly;
        this.fallback.required = this.hasAttribute('required');
        this.output.name = this.active ? name : '';
        this.output.disabled = disabled || !this.active;
        this.output.required = this.hasAttribute('required');
        this.editor.setAttribute('aria-label', label);
        this.editor.dataset.renderTheme = this.getAttribute('render-theme') || '';
        this.editor.contentEditable = String(!disabled && !readonly && Boolean(this.active) && this.mode === 'rich');
        for(const code of this.editor.querySelectorAll('pre > code'))code.contentEditable=this.editor.contentEditable;
        this.cleanTasks();
        this.sourceEditor.disabled = disabled;
        this.sourceEditor.readOnly = readonly;
        this.modeSwitch.disabled = disabled;
        this.listSwitch.disabled = disabled || readonly;
        for (const button of this.root.querySelectorAll('button[data-markdown-action]')) {
            if(['indent','outdent'].includes(button.dataset.markdownAction))continue;
            button.disabled = disabled || readonly;
        }
        const state=this.indentState??{available:false,increase:false,decrease:false};
        this.updateIndent(state.available,state.increase,state.decrease);
        this.updateTableContext();
    }

    async initialize() {
        try {
            // An embedding application can supply its own synchronous Swift/WASM
            // mount callback before connecting the element, avoiding a second binary.
            this.mountEditor ??= await standaloneMount();
            this.mountEditor(this.root, {source:this.fallback.value, theme:this.getAttribute('render-theme') || ''});
            if (this.root.dataset.markdownState !== 'ready') throw new Error('Packdown WASM unavailable.');
            this.active = true;
            // Restore before making the editor visible, without autofocus,
            // animation, content changes or writing the initial defaults.
            if ((this.pendingMode ?? this.initialPreferences.mode) === 'markdown') this.setMode('markdown', false);
            this.fallback.hidden = true;
            this.root.hidden = false;
            this.syncAttributes();
            this.root.addEventListener('input', event => {
                // Only dispatch one component input event per exported edit.
                if (event.target !== this.output) event.stopPropagation();
            });
            this.output.addEventListener('input', () => {
                this.dispatchEvent(new Event('input', {bubbles:true}));
            });
            this.editor.addEventListener('focus', () => { this.focusValue = this.value; });
            this.editor.addEventListener('blur', () => {
                if (this.focusValue !== this.value) this.dispatchEvent(new Event('change', {bubbles:true}));
            });
        } catch (error) {
            this.loadError = error;
            // The original source remains a named editable textarea on failure.
            this.root.hidden = true;
            this.fallback.hidden = false;
        }
    }
}

customElements.define('packdown-editor', PackdownEditor);

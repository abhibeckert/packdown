import {makeEditor as makePrototype} from './fixture.js';
import {equal} from './assertions.js';

// Animation tests start closed using isolated saved preferences.
function prototype(source,theme='default') {
    const fixture=makePrototype(source,theme);
    fixture.field.preferenceStorage={
        getItem:()=>JSON.stringify({toolbarOpen:false}),
        setItem:()=>{}
    };
    return fixture;
}

async function fixture(context, source, theme = 'default') {
    const f = prototype(source, theme);
    context.mount(f.field);
    await f.mount();
    return {root:f.root, editor:f.root.querySelector('[data-markdown-editor]'), output:f.root.querySelector('[data-markdown-output]')};
}

function select(node, begin, end = begin) {
    const range = document.createRange();
    range.setStart(node, begin); range.setEnd(node, end);
    const selection = window.getSelection();
    selection.removeAllRanges(); selection.addRange(range);
}
function enter(editor, shiftKey = false) {
    editor.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', shiftKey, bubbles:true, cancelable:true}));
}
function insert(text) { document.execCommand('insertText', false, text); }

export function registerTests(test) {
    test('WASM renders paragraphs, hard breaks, bold and inert HTML while preserving original source', async context => {
        const text = 'A **bold** line  \nNext\n\n<script>not HTML</script>';
        const f = await fixture(context,text);
        equal(f.editor.querySelectorAll('p').length,2);
        equal(f.editor.querySelector('strong').textContent,'bold');
        equal(f.editor.querySelectorAll('br').length,1);
        equal(f.editor.querySelector('script'),null);
        equal(f.output.value,text);
    });
    test('WASM renders Unicode grapheme clusters and escapes HTML', async context => {
        const source = '**Café 👩🏽‍💻** and e\u0301, 中文, & <script>';
        const f = await fixture(context, source);
        equal(f.editor.querySelector('strong').textContent, 'Café 👩🏽‍💻');
        equal(f.editor.querySelector('script'), null);
        equal(f.editor.textContent, 'Café 👩🏽‍💻 and e\u0301, 中文, & <script>');
        equal(f.output.value, source);
    });
    test('headings render semantically and survive rich editing', async context => {
        const source = '  # Title ##\n\nSecond **heading**\n---\n\n###### Last\n\nBody.';
        const f = await fixture(context, source);
        equal(f.editor.querySelector('h1').textContent, 'Title');
        equal(f.editor.querySelector('h2 strong').textContent, 'heading');
        equal(f.editor.querySelector('h6').textContent, 'Last');
        equal(getComputedStyle(f.editor.firstElementChild).marginTop, '0px');
        equal(parseFloat(getComputedStyle(f.editor.querySelector('h2')).marginTop)>0,true);
        equal(Math.abs(f.editor.firstElementChild.getBoundingClientRect().top -
            f.editor.getBoundingClientRect().top - parseFloat(getComputedStyle(f.editor).paddingTop))<.1,true);
        equal(f.output.value, source);
        f.editor.focus();
        select(f.editor.querySelector('p').firstChild, 5);
        insert(' More');
        equal(f.output.value, '# Title\n\n## Second **heading**\n\n###### Last\n\nBody. More');
        select(f.editor.querySelector('h1').firstChild, 5);
        insert(' updated');
        equal(f.output.value, '# Title updated\n\n## Second **heading**\n\n###### Last\n\nBody. More');
    });
    test('Heading button defaults to H2 and selects H1–H6 through one contextual switch',async context=>{
        const f=await fixture(context,'Title\n\nBody.');
        const button=f.root.querySelector('[data-markdown-action=heading]');
        const row=f.root.querySelector('[data-markdown-heading-tools]');
        const headings=row.querySelector('packdown-switch');
        f.root.querySelector('[data-markdown-action=menu]').click();
        f.editor.focus();select(f.editor.querySelector('p').firstChild,2);
        document.dispatchEvent(new Event('selectionchange'));
        equal(button.dataset.headingLevel,'2');equal(button.getAttribute('aria-pressed'),'false');equal(row.inert,true);
        button.click();
        equal(f.output.value,'## Title\n\nBody.');equal(f.editor.querySelector('h2').textContent,'Title');
        equal(headings.value,'2');equal(row.inert,false);
        equal(headings.querySelectorAll('button svg').length,6);
        for(const level of [1,3,4,5,6]){
            headings.querySelector('button[value="'+level+'"]').click();
            equal(f.output.value,'#'.repeat(level)+' Title\n\nBody.');
            equal(headings.value,String(level));
            equal(button.dataset.headingLevel,String(level));
        }
        headings.querySelector('button[value="6"]').click();
        equal(f.output.value,'Title\n\nBody.');equal(row.inert,true);
        document.execCommand('undo',false,'');
        equal(f.output.value,'###### Title\n\nBody.');
        document.dispatchEvent(new Event('selectionchange'));
        equal(headings.value,'6');
        select(f.editor.querySelector('p').firstChild,1);document.dispatchEvent(new Event('selectionchange'));
        equal(row.inert,true);equal(button.dataset.headingLevel,'2');
    });
    test('Heading switch edits ATX and Setext in Markdown mode and respects code and list context',async context=>{
        const initial='Paragraph\n\nSetext title\n===\n\n- List\n\n```\n## Code\n```';
        const f=prototype(initial);context.mount(f.field);await f.mount();f.field.mode='markdown';
        const area=f.field.sourceEditor,button=f.field.headingButton,heads=f.field.headingSwitch;
        f.root.querySelector('[data-markdown-action=menu]').click();
        const choose=(text,offset=0)=>{const start=area.value.indexOf(text)+offset;area.focus();area.setSelectionRange(start,start);area.dispatchEvent(new Event('select'));};
        choose('Paragraph',4);button.click();
        equal(f.field.value,'## '+initial);equal(heads.value,'2');equal(area.selectionStart,7);
        heads.querySelector('button[value="4"]').click();
        equal(f.field.value,'#### '+initial);equal(heads.value,'4');
        heads.querySelector('button[value="4"]').click();
        equal(f.field.value,initial);
        choose('Setext title',3);equal(heads.value,'1');
        heads.querySelector('button[value="6"]').click();
        equal(f.field.value,'Paragraph\n\n###### Setext title\n\n- List\n\n```\n## Code\n```');
        document.execCommand('undo',false,'');equal(f.field.value,initial);
        choose('- List',3);equal(button.disabled,true);
        choose('## Code',4);equal(button.disabled,true);
    });
    test('Heading segments slide into the same attached second row without shifting content',async context=>{
        for(const width of ['600px','320px']){
            const f=prototype('Before\n\n## Heading\n\n| A | B |\n| C | D |');
            f.field.style.width=width;context.mount(f.field);await f.mount();
            const editor=f.field.editor,toolbar=f.root.querySelector('[data-markdown-toolbar]'),row=f.field.headingTools;
            const table=f.field.tableTools,trigger=f.root.querySelector('[data-markdown-action=menu]');
            const settle=async()=>{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));await Promise.allSettled(toolbar.getAnimations({subtree:true}).map(a=>a.finished));};
            const choose=node=>{editor.focus();select(node,0);document.dispatchEvent(new Event('selectionchange'));};
            const rect=node=>node.getBoundingClientRect();
            choose(editor.querySelector('p').firstChild);trigger.click();await settle();
            const initial=rect(toolbar),body=rect(editor);
            equal(rect(row).height,0);equal(row.inert,true);
            choose(editor.querySelector('h2').firstChild);await settle();
            equal(row.inert,false);equal(f.field.headingSwitch.value,'2');
            equal(Math.abs(rect(row).height-rect(trigger).height)<.2,true);
            equal(Math.abs(rect(toolbar).height-initial.height-rect(row).height)<.2,true);
            equal(Math.abs(rect(toolbar).width-initial.width)<.2,true);
            equal(Math.abs(rect(editor).top-body.top)<.2,true);
            equal([...row.querySelectorAll('button')].every(button=>rect(button).width>0&&rect(button).left>=rect(row).left-.2&&rect(button).right<=rect(row).right+.2),true);
            trigger.click();await settle();equal(rect(row).height,0);equal(row.inert,true);
            trigger.click();await settle();equal(row.inert,false);
            choose(editor.querySelector('td').firstChild);await settle();
            equal(row.inert,true);equal(rect(row).height,0);equal(table.inert,false);
        }
    });
    test('Headerless tables round trip and cells edit without inventing a header',async context=>{
        const source='| A | B |\n| C | D |';
        const f=await fixture(context,source);
        const table=f.editor.querySelector('table');
        equal(table.rows.length,2);equal(table.querySelectorAll('th').length,0);
        equal(f.output.value,source);
        f.editor.focus();select(table.rows[0].cells[0].firstChild,1);insert(' 1');
        equal(f.output.value,'| A 1 | B |\n| C | D |');
        f.editor.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));
        const active=window.getSelection().anchorNode;
        equal((active.nodeType===1?active:active.parentElement).closest('td'),table.rows[0].cells[1]);
        insert('Next ');equal(f.output.value,'| A 1 | Next B |\n| C | D |');
        f.root.querySelector('[data-markdown-action=menu]').click();
        document.dispatchEvent(new Event('selectionchange'));
        equal(f.root.querySelector('[data-markdown-table-tools]').hasAttribute('data-active'),true);
        equal(f.root.querySelector('[data-markdown-action=table]').disabled,true);
        f.root.querySelector('[data-table-operation=header]').click();
        equal(f.editor.querySelectorAll('th').length,2);
        equal(f.output.value,'| A 1 | Next B |\n| --- | --- |\n| C | D |');
        document.execCommand('undo',false,'');
        equal(f.output.value,'| A 1 | Next B |\n| C | D |');
    });
    test('Table toolbar inserts headerless cells and edits structure and alignment',async context=>{
        const f=await fixture(context,'');
        f.root.querySelector('[data-markdown-action=menu]').click();
        f.editor.focus();select(f.editor.querySelector('p'),0);
        const button=f.root.querySelector('[data-markdown-action=table]');button.click();
        equal(f.editor.querySelectorAll('td').length,4);
        equal(f.output.value,'|  |  |\n|  |  |');
        insert('A');equal(f.output.value,'| A |  |\n|  |  |');
        f.root.querySelector('[data-table-operation=column]').click();
        equal(f.editor.querySelectorAll('td').length,6);
        equal(f.output.value,'| A |  |  |\n|  |  |  |');
        const alignment=f.root.querySelector('[data-table-operation=align-right]');alignment.click();
        equal(alignment.getAttribute('aria-pressed'),'true');
        equal(f.output.value,'| --- | ---: | --- |\n| A |  |  |\n|  |  |  |');
        f.root.querySelector('[data-table-operation=row]').click();
        equal(f.editor.querySelectorAll('tr').length,3);
        f.root.querySelector('[data-table-operation=remove-row]').click();
        equal(f.editor.querySelectorAll('tr').length,2);
        f.root.querySelector('[data-table-operation=remove-column]').click();
        equal(f.editor.querySelectorAll('td').length,4);
        equal(f.output.value,'| A |  |\n|  |  |');
    });
    test('Table controls slide into an attached row without moving content or changing collapsed toolbar size',async context=>{
        for(const width of ['600px','320px']){
            const f=prototype('Before\n\n| A | B |\n| C | D |\n\nAfter');
            f.field.style.width=width;context.mount(f.field);await f.mount();
            const editor=f.root.querySelector('[data-markdown-editor]'),toolbar=f.root.querySelector('[data-markdown-toolbar]'),row=toolbar.querySelector('[data-markdown-table-tools]'),trigger=toolbar.querySelector('[data-markdown-action=menu]');
            const settle=async()=>{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));await Promise.allSettled(toolbar.getAnimations({subtree:true}).map(a=>a.finished));};
            const choose=node=>{editor.focus();select(node,0);document.dispatchEvent(new Event('selectionchange'));};
            const rect=node=>node.getBoundingClientRect();
            choose(editor.querySelector('p').firstChild);trigger.click();await settle();
            const initial=rect(toolbar),body=rect(editor),close=rect(trigger);
            equal(rect(row).height,0);equal(row.inert,true);
            choose(editor.querySelector('td').firstChild);await settle();
            equal(row.inert,false);equal(row.querySelectorAll('button svg').length,9);
            equal(Math.abs(rect(row).height-rect(trigger).height)<.2,true);
            equal(Math.abs(rect(toolbar).height-initial.height-rect(row).height)<.2,true);
            equal(Math.abs(rect(toolbar).width-initial.width)<.2,true);
            equal(Math.abs(rect(editor).top-body.top)<.2,true);
            equal(Math.abs(rect(trigger).right-close.right)<.2,true);
            const buttons=[...row.querySelectorAll('button')];
            equal(buttons.every(button=>rect(button).width>0&&rect(button).left>=rect(row).left-.2&&rect(button).right<=rect(row).right+.2),true);
            trigger.click();await settle();equal(rect(row).height,0);equal(row.inert,true);
            trigger.click();await settle();equal(row.inert,false);equal(rect(row).height>0,true);
            choose(editor.querySelector('p').firstChild);await settle();
            equal(rect(row).height,0);equal(row.inert,true);
            equal(f.root.querySelector('[data-markdown-action=table]').disabled,false);
        }
    });
    test('Typing a pipe row and Enter creates an editable headerless table',async context=>{
        const f=await fixture(context,'');f.editor.focus();select(f.editor.querySelector('p'),0);
        insert('| One | Two |');enter(f.editor);
        equal(f.editor.querySelectorAll('td').length,2);
        equal(f.output.value,'| One | Two |');
        const cell=f.editor.querySelector('td');select(cell.firstChild,3);insert('!');
        equal(f.output.value,'| One! | Two |');
        document.execCommand('undo',false,'');equal(f.output.value,'| One | Two |');
    });
    test('Reference links and images stay semantic and preserve shared definitions through rich edits',async context=>{
        const source='Read [**Guide**][docs] and [Docs]. ![Logo][img]\n\n[docs]: /guide "A title"\n[img]: /logo.svg';
        const f=await fixture(context,source);
        equal(f.editor.querySelector('a').getAttribute('href'),'/guide');
        equal(f.editor.querySelectorAll('a').length,2);equal(f.editor.querySelector('img').getAttribute('src'),'/logo.svg');
        equal(f.editor.querySelectorAll('[data-packdown-link-definition]').length,2);
        equal(f.output.value,source);
        f.editor.focus();select(f.editor.querySelector('p').firstChild,4);insert(' more');
        equal(f.output.value.includes('Read more [**Guide**][docs] and [Docs]. ![Logo][img]'),true);
        equal(f.output.value.includes('[docs]: /guide "A title"'),true);
        equal(f.output.value.includes('[img]: /logo.svg'),true);
        f.root.querySelector('[data-markdown-action=menu]').click();
        select(f.editor.querySelector('a strong').firstChild,1);document.dispatchEvent(new Event('selectionchange'));
        f.root.querySelector('[data-markdown-action=link]').click();
        const url=f.root.querySelector('[data-markdown-link-url]');equal(url.value,'/guide');
        url.value='/other';url.dispatchEvent(new Event('input',{bubbles:true}));
        equal(f.output.value.includes('/other'),true);equal(f.output.value.includes('[Docs]'),true);
        equal(f.output.value.includes('[docs]: /guide "A title"'),true);
    });
    test('Reference link URL editing in Markdown mode converts only the selected occurrence',async context=>{
        const source='[Read][docs] and [Docs]\n\n[docs]: /guide "Title"';
        const f=prototype(source);context.mount(f.field);await f.mount();
        f.field.mode='markdown';const area=f.root.querySelector('[data-markdown-source]');area.focus();area.setSelectionRange(2,2);
        f.root.querySelector('[data-markdown-action=menu]').click();f.root.querySelector('[data-markdown-action=link]').click();
        const url=f.root.querySelector('[data-markdown-link-url]');equal(url.value,'/guide');
        url.value='/new';url.dispatchEvent(new Event('input',{bubbles:true}));
        equal(f.field.value,'[Read](/new "Title") and [Docs]\n\n[docs]: /guide "Title"');
    });
    test('Reference image URLs can be changed without altering a shared definition',async context=>{
        const source='![Logo][img] and ![Other][img]\n\n[img]: /logo.svg "Title"';
        const f=prototype(source);context.mount(f.field);await f.mount();
        f.field.mode='markdown';const area=f.root.querySelector('[data-markdown-source]');area.focus();area.setSelectionRange(4,4);
        f.root.querySelector('[data-markdown-action=menu]').click();f.root.querySelector('[data-markdown-action=image]').click();
        const url=f.root.querySelector('[data-markdown-link-url]');equal(url.value,'/logo.svg');
        url.value='/new.svg';url.dispatchEvent(new Event('input',{bubbles:true}));
        equal(f.field.value,'![Logo](/new.svg "Title") and ![Other][img]\n\n[img]: /logo.svg "Title"');
    });
    test('Footnotes are hidden in rich text but preserved exactly through unrelated edits and mode switches',async context=>{
        const source='Text[^n].\n\n[^n]: First **note**.\n    Second line with "quotes" & <script>.';
        const f=prototype(source);context.mount(f.field);await f.mount();
        const editor=f.root.querySelector('[data-markdown-editor]'),output=f.root.querySelector('[data-markdown-output]');
        const marker=editor.querySelector('[data-packdown-footnote-reference]');
        const definition=editor.querySelector('[data-packdown-footnote-definition]');
        equal(marker.hidden,true);equal(definition.hidden,true);equal(editor.querySelector('section.footnotes'),null);
        equal(output.value,source);
        editor.focus();select(editor.querySelector('p').firstChild,2);insert('x');
        equal(output.value,'Texxt[^n].\n\n[^n]: First **note**.\n    Second line with "quotes" & <script>.');
        const switcher=f.root.querySelector('[data-markdown-mode]');switcher.querySelector('button[value=markdown]').click();
        const area=f.root.querySelector('[data-markdown-source]');equal(area.value,output.value);
        area.value=area.value.replace('First **note**.','Updated **note**.');
        area.dispatchEvent(new Event('input',{bubbles:true}));
        switcher.querySelector('button[value=rich]').click();
        equal(editor.querySelector('[data-packdown-footnote-reference]').hidden,true);
        equal(editor.querySelector('[data-packdown-footnote-definition]').getAttribute('data-packdown-footnote-definition'),'[^n]: Updated **note**.\n    Second line with "quotes" & <script>.');
        equal(output.value,'Texxt[^n].\n\n[^n]: Updated **note**.\n    Second line with "quotes" & <script>.');
    });
    test('Removing a hidden definition during a rich-text edit does not delete its Markdown source',async context=>{
        const source='Keep[^n].\n\nFirst.\n\n[^n]: Hidden **note**.\n\nLast.';
        const f=await fixture(context,source);
        f.editor.focus();
        // Native selection replacement may consume invisible nodes between blocks.
        f.editor.querySelector('[data-packdown-footnote-definition]').remove();
        f.editor.dispatchEvent(new Event('input',{bubbles:true}));
        equal(f.output.value,source);
        select(f.editor.querySelector('p').firstChild,4);insert('!');
        equal(f.output.value.includes('[^n]: Hidden **note**.'),true);
        equal(f.output.value.split('[^n]: Hidden **note**.').length,2);
        equal(f.output.value.includes('Keep![^n].'),true);
    });
    test('italic, bold italic, and strikethrough use only the attached toolbar', async context => {
        const f = await fixture(context,'Plain *italic* ***both*** ~~strike~~');
        const button = action => f.root.querySelector('[data-markdown-action='+action+']');
        f.editor.focus(); button('menu').click();
        const choose = (node,start,end) => {
            select(node,start,end);
            document.dispatchEvent(new Event('selectionchange'));
        };
        equal(f.editor.querySelector('em').textContent,'italic');
        equal(f.editor.querySelector('em strong').textContent,'both');
        equal(f.editor.querySelector('strike').textContent,'strike');
        choose(f.editor.querySelector('p').firstChild,0,5);
        equal(button('strikeThrough').inert,true);
        equal(f.root.querySelector('[data-markdown-floating]'),null);
        button('italic').click();
        equal(f.output.value,'*Plain* *italic* ***both*** ~~strike~~');
        choose(f.editor.querySelector('em strong').firstChild,0,4);
        equal(button('bold').getAttribute('aria-pressed'),'true');
        equal(button('italic').getAttribute('aria-pressed'),'true');
        button('italic').click();
        equal(f.editor.querySelector('em strong'),null);
        equal(f.output.value,'*Plain* *italic* **both** ~~strike~~');
        choose(f.editor.querySelector('strike').firstChild,0,6);
        equal(button('strikeThrough').inert,false);
        equal(button('strikeThrough').getAttribute('aria-pressed'),'true');
        button('strikeThrough').click();
        equal(f.output.value,'*Plain* *italic* **both** strike');
        equal(button('strikeThrough').inert,false);
        equal(button('strikeThrough').getAttribute('aria-pressed'),'false');
        document.dispatchEvent(new Event('selectionchange'));
        equal(button('strikeThrough').inert,false);
        button('strikeThrough').click();
        equal(f.output.value,'*Plain* *italic* **both** ~~strike~~');
        button('strikeThrough').click();
        equal(f.output.value,'*Plain* *italic* **both** strike');
        document.execCommand('undo',false,'');
        equal(f.output.value,'*Plain* *italic* **both** ~~strike~~');
        document.execCommand('redo',false,'');
        equal(f.output.value,'*Plain* *italic* **both** strike');
    });
    test('removed strike stays available until selection moves, typing begins or focus leaves', async context => {
        const f=await fixture(context,'Plain ~~strike~~ and ~~other~~');
        const button=f.root.querySelector('[data-markdown-action=strikeThrough]');
        f.root.querySelector('[data-markdown-action=menu]').click();
        f.editor.focus();
        const choose=(node,start,end=start)=>{
            select(node,start,end); document.dispatchEvent(new Event('selectionchange'));
        };
        const remove=()=>{
            choose(f.editor.querySelector('strike').firstChild,0,6);
            button.click();
            equal(button.inert,false);
            equal(button.getAttribute('aria-pressed'),'false');
        };
        remove();
        document.dispatchEvent(new Event('selectionchange'));
        equal(button.inert,false);
        const removed=window.getSelection().getRangeAt(0).cloneRange();
        choose(f.editor.querySelector('strike').firstChild,0,5);
        equal(button.getAttribute('aria-pressed'),'true');
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(removed);
        document.dispatchEvent(new Event('selectionchange'));
        equal(button.inert,true);
        f.root.parentElement.value='Plain ~~strike~~';
        remove();
        insert('replacement');
        equal(button.inert,true);
        f.root.parentElement.value='Plain ~~strike~~';
        remove();
        const outside=document.createElement('input');
        context.mount(outside); outside.focus();
        equal(button.inert,true);
    });
    test('contextual strike button animates from zero width, sliding bold and italic together', async context => {
        const f=prototype('Plain ~~strike~~');
        f.field.style.width='600px';
        context.mount(f.field); await f.mount();
        const button=action=>f.root.querySelector('[data-markdown-action='+action+']');
        const bold=button('bold'), italic=button('italic'), strike=button('strikeThrough');
        const formatting=f.root.querySelector('[data-markdown-formatting]');
        const rect=node=>node.getBoundingClientRect();
        const near=(a,b)=>equal(Math.abs(a-b)<1,true);
        const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const settle=async()=>{await frames();await Promise.allSettled(f.root.getAnimations({subtree:true}).map(a=>a.finished));};
        const choose=(node,start,end)=>{select(node,start,end);document.dispatchEvent(new Event('selectionchange'));};
        button('menu').click(); f.field.editor.focus();
        const plain=f.field.editor.querySelector('p').firstChild, struck=f.field.editor.querySelector('strike').firstChild;
        choose(plain,0,5); await settle();
        const closedBold=rect(bold).left, closedItalic=rect(italic).left;
        const fullWidth=rect(bold).width, initialWidth=rect(formatting).width;
        equal(strike.inert,true); near(rect(strike).width,0);
        const icon=strike.querySelector('svg'), line=icon.querySelector('path:last-child');
        equal(line.getBBox().width,78);
        equal(line.getBBox().height,12);
        const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
        const transitionMidpoint=async()=>{
            await frames();
            const animations=[...formatting.getAnimations(),...strike.getAnimations()].filter(a=>a.transitionProperty==='width');
            equal(animations.length,2);
            for(const a of animations) { a.pause(); a.currentTime=a.effect.getTiming().duration/2; }
            await frames();
            const width=rect(strike).width;
            equal(width>0 && width<fullWidth,true);
            near(rect(formatting).width,initialWidth+width);
            near(rect(bold).left,closedBold-width);
            near(rect(italic).left,closedItalic-width);
            for(const a of animations) a.finish();
        };
        choose(struck,0,6);
        equal(strike.inert,false);
        if(!reduced) await transitionMidpoint();
        await settle();
        near(rect(strike).width,fullWidth);
        near(rect(bold).left,closedBold-fullWidth);
        near(rect(italic).left,closedItalic-fullWidth);
        choose(plain,0,5);
        equal(strike.inert,true);
        if(!reduced) await transitionMidpoint();
        await settle();
        near(rect(strike).width,0);
        near(rect(bold).left,closedBold); near(rect(italic).left,closedItalic);
    });
    test('typing emphasis and strikethrough transforms syntax and preserves Markdown', async context => {
        for (const [syntax,tag,expected] of [['*word*','em,i','*word*'],['***word***','em strong,em b,i strong,i b,strong em,strong i,b em,b i','***word***'],['~~word~~','strike,s,del','~~word~~']]) {
            const f = await fixture(context,'Before ');
            f.editor.focus(); select(f.editor.querySelector('p').firstChild,7);
            for (const char of syntax) insert(char);
            await new Promise(resolve=>setTimeout(resolve,40));
            equal(f.editor.querySelector(tag)?.textContent,'word',syntax+' DOM: '+f.editor.innerHTML);
            equal(f.output.value,'Before '+expected);
        }
    });
    test('source toolbar toggles combined styles and reveals strikethrough only for its selection', async context => {
        const f=prototype('Alpha ***Beta*** ~~Gamma~~');
        context.mount(f.field); await f.mount();
        f.field.mode='markdown';
        const button=action=>f.root.querySelector('[data-markdown-action='+action+']');
        const textarea=f.field.sourceEditor;
        button('menu').click();
        textarea.setSelectionRange(9,13);
        textarea.dispatchEvent(new Event('select'));
        equal(button('bold').getAttribute('aria-pressed'),'true');
        equal(button('italic').getAttribute('aria-pressed'),'true');
        button('italic').click();
        equal(f.field.value,'Alpha **Beta** ~~Gamma~~');
        textarea.setSelectionRange(17,22);
        textarea.dispatchEvent(new Event('select'));
        equal(button('strikeThrough').inert,false);
        button('strikeThrough').click();
        equal(f.field.value,'Alpha **Beta** Gamma');
        equal(button('strikeThrough').inert,false);
        equal(button('strikeThrough').getAttribute('aria-pressed'),'false');
        textarea.dispatchEvent(new Event('select'));
        equal(button('strikeThrough').inert,false);
        button('strikeThrough').click();
        equal(f.field.value,'Alpha **Beta** ~~Gamma~~');
        button('strikeThrough').click();
        textarea.setSelectionRange(0,0);
        textarea.dispatchEvent(new Event('selectionchange'));
        equal(button('strikeThrough').inert,true);
    });
    test('nested lists render semantically and survive edits', async context => {
        const source='3. First\n   - **Nested**\n   - Next\n4. Last\n\nAfter';
        const f=await fixture(context,source);
        equal(f.editor.querySelector('ol').getAttribute('start'),'3');
        equal(f.editor.querySelectorAll('ol > li').length,2);
        equal(f.editor.querySelectorAll('ol > li > ul > li').length,2);
        equal(f.editor.querySelector('ul strong').textContent,'Nested');
        equal(f.output.value,source);
        f.editor.focus();
        select(f.editor.querySelector('ul strong').firstChild,6);
        insert(' updated');
        equal(f.output.value,'3. First\n   - **Nested updated**\n   - Next\n4. Last\n\nAfter');
    });
    test('list switch expands from one icon and changes list type or removes it', async context => {
        const f=await fixture(context,'First');
        const sw=f.root.querySelector('[data-markdown-list]');
        const control=type=>sw.querySelector('button[value='+type+']');
        const settle=async()=>{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));await Promise.allSettled(f.root.getAnimations({subtree:true}).map(a=>a.finished));};
        f.editor.focus(); select(f.editor.querySelector('p').firstChild,2);
        f.root.querySelector('[data-markdown-action=menu]').click(); await settle();
        equal(sw.hasAttribute('data-expanded'),false);
        equal(control('ordered').inert,true);
        equal(sw.querySelectorAll('button').length,3);
        equal(control('task').inert,true);
        control('unordered').click();await settle();
        equal(sw.hasAttribute('data-expanded'),true);
        equal(control('ordered').inert,false);
        equal(f.output.value,'- First',f.editor.innerHTML);
        equal(sw.value,'unordered');
        equal(sw.hasAttribute('data-expanded'),true);
        control('ordered').click();
        equal(f.output.value,'1. First');
        equal(sw.value,'ordered');
        control('ordered').click();await settle();
        equal(f.output.value,'First');
        equal(sw.hasAttribute('data-expanded'),false);
    });
    test('list Enter creates items, Tab nests them, Shift-Tab outdents, empty Enter exits', async context => {
        const f=await fixture(context,'- First');
        f.editor.focus(); select(f.editor.querySelector('li').firstChild,5);
        enter(f.editor);insert('Second');
        equal(f.output.value,'- First\n- Second');
        const tab=(shiftKey=false)=>f.editor.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey,bubbles:true,cancelable:true}));
        tab();
        equal(f.output.value,'- First\n  - Second');
        tab(true);
        equal(f.output.value,'- First\n- Second');
        enter(f.editor);enter(f.editor);
        insert('After');
        equal(f.output.value,'- First\n- Second\n\nAfter');
    });
    test('indent and outdent buttons share list nesting behavior and exit the list at zero', async context => {
        const f=await fixture(context,'- First\n- Second');
        const button=action=>f.root.querySelector('[data-markdown-action='+action+']');
        f.editor.focus();button('menu').click();
        const choose=(node,start)=>{select(node,start);document.dispatchEvent(new Event('selectionchange'));};
        choose(f.editor.querySelector('li').firstChild,2);
        equal(button('indent').inert,false);
        equal(button('indent').disabled,true);
        equal(button('outdent').disabled,false);
        const triangle=action=>{
            const parts=button(action).querySelector('svg path').getAttribute('d').split('M').filter(Boolean);
            equal(parts.length,5);
            const points=parts[4].match(/-?\d+(?:\.\d+)?/g).map(Number);
            const distance=(a,b)=>Math.hypot(points[a]-points[b],points[a+1]-points[b+1]);
            equal(Math.abs(distance(0,2)-distance(2,4))<.001,true);
            equal(Math.abs(distance(0,2)-distance(0,4))<.001,true);
            equal((points[1]+points[5])/2,34);
            return points[2]-points[0];
        };
        equal(triangle('indent')>0,true);
        equal(triangle('outdent')<0,true);
        choose(f.editor.querySelectorAll('li')[1].firstChild,2);
        equal(button('indent').disabled,false);
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        await Promise.allSettled(f.root.getAnimations({subtree:true}).map(a=>a.finished));
        const left=button('outdent'), right=button('indent');
        const l=left.getBoundingClientRect(), r=right.getBoundingClientRect();
        const gap=right.querySelector('svg').getBoundingClientRect().left-left.querySelector('svg').getBoundingClientRect().right;
        equal(Math.abs(gap-4)<.2,true);
        equal(Math.abs(l.right-r.left)<.1,true);
        equal(l.height,r.height);
        equal(l.width+r.width<2*button('bold').getBoundingClientRect().width,true);
        button('indent').click();
        equal(f.output.value,'- First\n  - Second');
        button('outdent').click();
        equal(f.output.value,'- First\n- Second');
        button('outdent').click();
        equal(f.output.value,'- First\n\nSecond',f.editor.innerHTML);
        equal(button('outdent').inert,true);
        equal(button('indent').inert,true);
    });
    test('typing a Markdown list prefix creates an editable list', async context => {
        const f=await fixture(context,'');
        f.editor.focus();select(f.editor.querySelector('p'),0);
        insert('-');insert(' ');
        await new Promise(resolve=>setTimeout(resolve,40));
        insert('Item');
        equal(f.editor.querySelector('ul li')?.textContent,'Item');
        equal(f.output.value,'- Item',f.editor.innerHTML);
    });
    test('source list segments edit whole lines and Enter continues numbering', async context => {
        const f=prototype('First');
        context.mount(f.field);await f.mount();f.field.mode='markdown';
        const sw=f.root.querySelector('[data-markdown-list]');
        const control=type=>sw.querySelector('button[value='+type+']');
        f.field.sourceEditor.setSelectionRange(5,5);
        f.root.querySelector('[data-markdown-action=menu]').click();
        control('unordered').click();control('ordered').click();
        equal(f.field.value,'1. First');
        equal(sw.value,'ordered');
        f.field.sourceEditor.setSelectionRange(8,8);
        f.field.sourceEditor.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
        equal(f.field.value,'1. First\n2. ');
        f.field.sourceEditor.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
        equal(f.field.value,'1. First\n');
    });
    test('source Tab and Shift-Tab nest and outdent one level', async context => {
        const f=prototype('- First\n- Second\n  - Nested\n    - Deep');
        context.mount(f.field);await f.mount();f.field.mode='markdown';
        const textarea=f.field.sourceEditor;
        const tab=shiftKey=>textarea.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey,bubbles:true,cancelable:true}));
        textarea.setSelectionRange(f.field.value.length,f.field.value.length);
        tab(true);
        equal(f.field.value,'- First\n- Second\n  - Nested\n  - Deep');
        tab();
        equal(f.field.value,'- First\n- Second\n  - Nested\n    - Deep');
    });
    test('source indentation toolbar outdents nested items and removes a top-level marker', async context => {
        const f=prototype('- First\n- Second');context.mount(f.field);await f.mount();f.field.mode='markdown';
        const textarea=f.field.sourceEditor,button=action=>f.root.querySelector('[data-markdown-action='+action+']');
        textarea.setSelectionRange(f.field.value.length,f.field.value.length);
        textarea.dispatchEvent(new Event('select'));
        button('menu').click();
        equal(button('indent').disabled,false);
        button('indent').click();
        equal(f.field.value,'- First\n  - Second');
        button('outdent').click();
        equal(f.field.value,'- First\n- Second');
        button('outdent').click();
        equal(f.field.value,'- First\n\nSecond');
        equal(button('outdent').inert,true);
    });
    test('task checkboxes render, toggle Markdown, and expose a contextual list segment', async context => {
        const f=await fixture(context,'- [ ] Open\n- [x] Done\n- Normal');
        const boxes=f.editor.querySelectorAll('input[data-packdown-task]');
        equal(boxes.length,2);
        equal(boxes[0].checked,false);equal(boxes[1].checked,true);
        equal(f.output.value,'- [ ] Open\n- [x] Done\n- Normal');
        f.editor.focus();f.root.querySelector('[data-markdown-action=menu]').click(); select(f.editor.querySelector('li').lastChild,2);
        document.dispatchEvent(new Event('selectionchange'));
        const sw=f.root.querySelector('[data-markdown-list]');
        const control=type=>sw.querySelector('button[value='+type+']');
        equal(sw.value,'task');equal(control('task').inert,false);
        boxes[0].click();await Promise.resolve();equal(f.output.value,'- [x] Open\n- [x] Done\n- Normal',f.editor.innerHTML);
        document.execCommand('undo',false,'');equal(f.output.value,'- [ ] Open\n- [x] Done\n- Normal',f.editor.innerHTML);
        document.execCommand('redo',false,'');equal(f.output.value,'- [x] Open\n- [x] Done\n- Normal',f.editor.innerHTML);
        select(f.editor.querySelector('li').lastChild,2);document.dispatchEvent(new Event('selectionchange'));
        control('unordered').click();equal(f.output.value,'- Open\n- [x] Done\n- Normal');
        equal(control('task').inert,false);
        control('task').click();equal(f.output.value,'- [ ] Open\n- [x] Done\n- Normal');
        select(f.editor.querySelectorAll('li')[2].firstChild,1);
        document.dispatchEvent(new Event('selectionchange'));
        equal(sw.value,'unordered');equal(control('task').inert,true);
        f.root.closest('packdown-editor').setAttribute('readonly','');
        const old=f.output.value;f.editor.querySelector('input').click();equal(f.output.value,old);
    });
    test('typing a checkbox marker and pressing Enter creates unchecked task items', async context => {
        const f=await fixture(context,'- ');
        f.editor.focus();select(f.editor.querySelector('li'),0);
        insert('[x]');insert(' ');
        await new Promise(resolve=>setTimeout(resolve,60));
        insert('First');
        equal(f.output.value,'- [x] First',f.editor.innerHTML);
        enter(f.editor);insert('Second');
        equal(f.output.value,'- [x] First\n- [ ] Second',f.editor.innerHTML);
        enter(f.editor);enter(f.editor);insert('After');
        equal(f.output.value,'- [x] First\n- [ ] Second\n\nAfter',f.editor.innerHTML);
    });
    test('task indent and outdent preserve checked state', async context => {
        const f=await fixture(context,'- [ ] Parent\n- [x] Child');
        f.editor.focus();f.root.querySelector('[data-markdown-action=menu]').click();
        select(f.editor.querySelectorAll('li')[1].lastChild,2);
        document.dispatchEvent(new Event('selectionchange'));
        const button=action=>f.root.querySelector('[data-markdown-action='+action+']');
        button('indent').click();equal(f.output.value,'- [ ] Parent\n  - [x] Child',f.editor.innerHTML);
        button('outdent').click();equal(f.output.value,'- [ ] Parent\n- [x] Child',f.editor.innerHTML);
        button('outdent').click();equal(f.output.value,'- [ ] Parent\n\nChild',f.editor.innerHTML);
        equal(f.editor.querySelectorAll('input[data-packdown-task]').length,1);
    });
    test('source task segment and Enter preserve list indentation and checkbox state', async context => {
        const f=prototype('- [x] First');context.mount(f.field);await f.mount();f.field.mode='markdown';
        const source=f.field.sourceEditor,sw=f.root.querySelector('[data-markdown-list]');
        source.focus();source.setSelectionRange(source.value.length,source.value.length);source.dispatchEvent(new Event('select'));
        equal(sw.value,'task');
        const control=type=>sw.querySelector('button[value='+type+']');
        control('unordered').click();equal(f.field.value,'- First');equal(control('task').inert,false);
        control('task').click();equal(f.field.value,'- [ ] First');
        source.setSelectionRange(source.value.length,source.value.length);
        source.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
        equal(f.field.value,'- [ ] First\n- [ ] ');
        source.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
        equal(f.field.value,'- [ ] First\n');
    });
    test('block quotes and horizontal rules render semantically and survive edits', async context => {
        const source='> A **quote**\n>\n> Second\n\n---\n\nOutside';
        const f=await fixture(context,source);
        equal(f.editor.querySelector('blockquote strong').textContent,'quote');
        equal(f.editor.querySelectorAll('blockquote > p').length,2);
        equal(f.editor.querySelectorAll('hr').length,1);
        equal(f.output.value,source);
        f.editor.focus();select(f.editor.querySelector('blockquote strong').firstChild,5);
        insert(' updated');
        equal(f.output.value,'> A **quote updated**\n>\n> Second\n\n---\n\nOutside');
    });
    test('quote indentation reuses the list indent controls without new toolbar icons', async context => {
        const f=await fixture(context,'Outside\n\n> Quoted');
        f.editor.focus();f.root.querySelector('[data-markdown-action=menu]').click();
        const button=action=>f.root.querySelector('[data-markdown-action='+action+']');
        select(f.editor.querySelector('p').firstChild,2);
        document.dispatchEvent(new Event('selectionchange'));equal(button('indent').inert,true);
        select(f.editor.querySelector('blockquote p').firstChild,2);
        document.dispatchEvent(new Event('selectionchange'));equal(button('indent').inert,false);
        equal(button('indent').disabled,false);equal(button('outdent').disabled,false);
        button('indent').click();equal(f.output.value,'Outside\n\n> > Quoted',f.editor.innerHTML);
        button('outdent').click();equal(f.output.value,'Outside\n\n> Quoted',f.editor.innerHTML);
        button('outdent').click();equal(f.output.value,'Outside\n\nQuoted',f.editor.innerHTML);
        equal(button('indent').inert,true);
    });
    test('typing quote syntax creates a rich block quote and empty Enter exits', async context => {
        const f=await fixture(context,'');f.editor.focus();select(f.editor.querySelector('p'),0);
        insert('>');insert(' ');await new Promise(resolve=>setTimeout(resolve,60));
        insert('Quote');equal(f.output.value,'> Quote',f.editor.innerHTML);
        enter(f.editor);enter(f.editor);insert('Outside');
        equal(f.output.value,'> Quote\n\nOutside',f.editor.innerHTML);
    });
    test('horizontal rule syntax converts on Enter without taking away emphasis syntax', async context => {
        const f=await fixture(context,'');f.editor.focus();select(f.editor.querySelector('p'),0);
        insert('---');enter(f.editor);
        equal(f.editor.querySelectorAll('hr').length,1,f.editor.innerHTML);
        insert('After');equal(f.output.value,'---\n\nAfter',f.editor.innerHTML);
    });
    test('source quote indent and outdent affect quote depth and Enter continues it', async context => {
        const f=prototype('> Quoted');context.mount(f.field);await f.mount();f.field.mode='markdown';
        const source=f.field.sourceEditor,button=action=>f.root.querySelector('[data-markdown-action='+action+']');
        source.focus();source.setSelectionRange(source.value.length,source.value.length);source.dispatchEvent(new Event('select'));
        equal(button('indent').inert,false);
        button('indent').click();equal(f.field.value,'> > Quoted');
        button('outdent').click();equal(f.field.value,'> Quoted');
        source.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
        equal(f.field.value,'> Quoted\n> ');
        source.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
        equal(f.field.value,'> Quoted\n');
    });
    test('inline links render safely and the contextual toolbar adds edits and removes them', async context => {
        const f=await fixture(context,'Plain [**link**](/old "Title") [Unsafe](javascript:alert(1))');
        equal(f.editor.querySelectorAll('a').length,1);
        equal(f.editor.querySelector('a strong').textContent,'link');
        const button=f.root.querySelector('[data-markdown-action=link]');
        const panel=f.root.querySelector('[data-markdown-link-panel]'),url=panel.querySelector('input');
        const type=value=>{url.value=value;url.dispatchEvent(new Event('input',{bubbles:true}));};
        const close=()=>url.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
        f.editor.focus();f.root.querySelector('[data-markdown-action=menu]').click();
        select(f.editor.querySelector('p').firstChild,0);
        document.dispatchEvent(new Event('selectionchange'));equal(button.inert,false);
        select(f.editor.querySelector('p').firstChild,0,5);
        document.dispatchEvent(new Event('selectionchange'));equal(button.inert,false);
        button.click();equal(panel.hidden,false);
        type('javascript:alert(1)');equal(panel.hidden,false);
        equal(f.editor.querySelectorAll('a').length,1);
        type('https://example.org');equal(panel.hidden,false);equal(document.activeElement,url);
        equal(f.editor.querySelector('a').getAttribute('href'),'https://example.org');
        type('/new');equal(f.editor.querySelector('a').getAttribute('href'),'/new');
        type('');equal(f.editor.querySelectorAll('a').length,1);
        type('/again');equal(f.editor.querySelector('a').getAttribute('href'),'/again');
        close();equal(panel.hidden,true);
    });
    test('link button remains present and can insert at a collapsed caret', async context => {
        const f=await fixture(context,'Before ');f.editor.focus();
        select(f.editor.querySelector('p').firstChild,7);
        document.dispatchEvent(new Event('selectionchange'));
        const button=f.root.querySelector('[data-markdown-action=link]');
        f.root.querySelector('[data-markdown-action=menu]').click();equal(button.inert,false);
        button.click();const panel=f.root.querySelector('[data-markdown-link-panel]');
        const url=panel.querySelector('input');
        url.value='https';url.dispatchEvent(new Event('input',{bubbles:true}));
        url.value='https://example.org';url.dispatchEvent(new Event('input',{bubbles:true}));
        equal(f.editor.querySelector('a')?.textContent,'https://example.org',f.editor.innerHTML);
        equal(f.output.value,'Before [https://example.org](https://example.org)');
    });
    test('Escape cancels live URL changes while Enter keeps them', async context => {
        const original='Before [**Label**](</old> "Title")';
        const f=await fixture(context,original);f.editor.focus();
        select(f.editor.querySelector('strong').firstChild,2);
        document.dispatchEvent(new Event('selectionchange'));
        const button=f.root.querySelector('[data-markdown-action=link]');
        f.root.querySelector('[data-markdown-action=menu]').click();button.click();
        const panel=f.root.querySelector('[data-markdown-link-panel]'),url=panel.querySelector('input');
        const type=value=>{url.value=value;url.dispatchEvent(new Event('input',{bubbles:true}));};
        type('/new');type('');type('/again');
        url.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
        equal(panel.hidden,true);equal(f.output.value,original);equal(f.editor.querySelector('a').getAttribute('href'),'/old');
        equal(f.editor.querySelector('a').getAttribute('title'),'Title');
    });
    test('source link editing uses exact parser ranges and preserves label formatting and title', async context => {
        const f=prototype('[**Label**](/old "Title")');context.mount(f.field);await f.mount();f.field.mode='markdown';
        const source=f.field.sourceEditor,button=f.root.querySelector('[data-markdown-action=link]');
        source.focus();source.setSelectionRange(4,4);source.dispatchEvent(new Event('select'));
        equal(button.inert,false);button.click();
        const panel=f.root.querySelector('[data-markdown-link-panel]'),url=panel.querySelector('input');
        equal(url.value,'/old');url.value='/new(a)';url.dispatchEvent(new Event('input',{bubbles:true}));
        equal(f.field.value,'[**Label**](/new\\(a\\) "Title")');
        url.value='';url.dispatchEvent(new Event('input',{bubbles:true}));
        equal(f.field.value,'**Label**');
    });
    test('source Escape restores untouched link spelling and selection', async context => {
        const original='[**Label**](</old> "Title")';
        const f=prototype(original);context.mount(f.field);await f.mount();f.field.mode='markdown';
        const source=f.field.sourceEditor,button=f.root.querySelector('[data-markdown-action=link]');
        source.focus();source.setSelectionRange(4,4);source.dispatchEvent(new Event('select'));
        button.click();const panel=f.root.querySelector('[data-markdown-link-panel]'),url=panel.querySelector('input');
        url.value='/new';url.dispatchEvent(new Event('input',{bubbles:true}));
        url.value='';url.dispatchEvent(new Event('input',{bubbles:true}));
        url.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
        equal(panel.hidden,true);equal(f.field.value,original);equal(source.selectionStart,4);equal(source.selectionEnd,4);
    });
    test('typing Markdown link syntax and automatic URLs creates editable links', async context => {
        const f=await fixture(context,'');f.editor.focus();select(f.editor.querySelector('p'),0);
        insert('[Label](/docs');insert(')');
        await new Promise(resolve=>setTimeout(resolve,60));
        equal(f.editor.querySelector('a')?.getAttribute('href'),'/docs',f.editor.innerHTML);
        enter(f.editor);insert('https://example.org');insert(' ');
        await new Promise(resolve=>setTimeout(resolve,60));
        equal(f.editor.querySelectorAll('a').length,2,f.editor.innerHTML);
        equal(f.editor.querySelectorAll('a')[1].getAttribute('href'),'https://example.org');
    });
    test('images render with alternative text and the permanent URL-only toolbar inserts and edits them', async context => {
        const f=await fixture(context,'Before ');f.editor.focus();
        select(f.editor.querySelector('p').firstChild,7);document.dispatchEvent(new Event('selectionchange'));
        f.root.querySelector('[data-markdown-action=menu]').click();
        const button=f.root.querySelector('[data-markdown-action=image]');
        equal(button.inert,false);button.click();
        const panel=f.root.querySelector('[data-markdown-link-panel]'),url=panel.querySelector('input');
        equal(panel.getAttribute('aria-label'),'Edit image');
        equal(panel.querySelectorAll('input').length,1);
        equal(panel.querySelectorAll('button').length,0);
        const type=value=>{url.value=value;url.dispatchEvent(new Event('input',{bubbles:true}));};
        const key=value=>url.dispatchEvent(new KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));
        type('data:image/png,unsafe');equal(f.editor.querySelector('img'),null);
        type('/packdown.svg');equal(f.editor.querySelectorAll('img').length,1,f.editor.innerHTML);
        equal(f.editor.querySelector('img').getAttribute('alt'),'');
        equal(f.output.value,'Before ![](/packdown.svg)');
        type('/packdown.svg?version=2');equal(f.editor.querySelectorAll('img').length,1,f.editor.innerHTML);
        equal(f.output.value,'Before ![](/packdown.svg?version=2)');
        key('Enter');equal(panel.hidden,true);
        f.editor.querySelector('img').click();equal(button.getAttribute('aria-pressed'),'true');
        button.click();equal(url.value,'/packdown.svg?version=2');
        type('');equal(f.editor.querySelectorAll('img').length,0);
        key('Escape');equal(f.output.value,'Before ![](/packdown.svg?version=2)');
        equal(f.editor.querySelectorAll('img').length,1);
    });
    test('existing images retain alternative text and title on URL edits', async context => {
        const f=await fixture(context,'![**Logo**](/packdown.svg "Title")');
        equal(f.editor.querySelector('img').getAttribute('alt'),'Logo');
        f.editor.focus();f.root.querySelector('[data-markdown-action=menu]').click();
        f.editor.querySelector('img').click();
        const button=f.root.querySelector('[data-markdown-action=image]');button.click();
        const url=f.root.querySelector('[data-markdown-link-url]');
        url.value='/packdown.svg?updated';url.dispatchEvent(new Event('input',{bubbles:true}));
        equal(f.output.value,'![Logo](/packdown.svg?updated "Title")',f.editor.innerHTML);
        equal(f.editor.querySelector('img').getAttribute('title'),'Title');
    });
    test('source image editing preserves alt syntax and Escape restores the exact markup', async context => {
        const original='![**Alt**](</packdown.svg> "Title")';
        const f=prototype(original);context.mount(f.field);await f.mount();f.field.mode='markdown';
        const source=f.field.sourceEditor;source.focus();source.setSelectionRange(5,5);source.dispatchEvent(new Event('select'));
        const button=f.root.querySelector('[data-markdown-action=image]');
        equal(button.getAttribute('aria-pressed'),'true');button.click();
        const panel=f.root.querySelector('[data-markdown-link-panel]'),url=panel.querySelector('input');
        equal(url.value,'/packdown.svg');
        url.value='/packdown.svg?updated';url.dispatchEvent(new Event('input',{bubbles:true}));
        equal(f.field.value,'![**Alt**](/packdown.svg?updated "Title")');
        url.value='';url.dispatchEvent(new Event('input',{bubbles:true}));equal(f.field.value,'');
        url.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
        equal(panel.hidden,true);equal(f.field.value,original);equal(source.selectionStart,5);
    });
    test('combining marks on quotes cannot create HTML attributes in images or links', async context => {
        const f=await fixture(context,'![x"\u0301 onerror="not code](/packdown.svg) [Link](/page \'x"\u0301 onclick="not code\')');
        equal(f.editor.querySelector('img').getAttribute('onerror'),null);
        equal(f.editor.querySelector('a').getAttribute('onclick'),null);
        equal(f.editor.querySelector('img').getAttribute('alt'),'x"\u0301 onerror="not code');
    });
    test('typed Markdown image syntax creates a semantic image', async context => {
        const f=await fixture(context,'');f.editor.focus();select(f.editor.querySelector('p'),0);
        insert('![Logo](/packdown.svg');insert(')');
        await new Promise(resolve=>setTimeout(resolve,60));
        equal(f.editor.querySelector('img')?.getAttribute('src'),'/packdown.svg',f.editor.innerHTML);
        equal(f.output.value,'![Logo](/packdown.svg)');
    });
    test('inline code is fixed-width and never syntax-highlighted', async context => {
        const f=await fixture(context,'Inline `42 "hi" **bold**` and `https://example.org`.');
        const code=f.editor.querySelector('code');
        equal(code.textContent,'42 "hi" **bold**');
        equal(code.querySelector('strong,span,a'),null);
        equal(getComputedStyle(code).fontFamily.includes('monospace'),true);
        equal(f.editor.querySelectorAll('a').length,0);
    });
    test('code blocks highlight strings and numbers while preserving exact clipboard text', async context => {
        const source='```swift\n    let x = 42\n\tlet name = "hello"\n\n```';
        const f=await fixture(context,source);
        const code=f.editor.querySelector('pre > code');
        const value='    let x = 42\n\tlet name = "hello"\n\n';
        equal(code.textContent,value,code.innerHTML);
        equal(code.className,'language-swift');
        equal(CSS.highlights.get('packdown-code-string').size,1);
        equal(CSS.highlights.get('packdown-code-number').size,1);
        equal(f.output.value,source);
        f.editor.focus();
        const range=document.createRange();range.selectNodeContents(code);
        const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
        const clipboard=new DataTransfer();const event=new ClipboardEvent('copy',{clipboardData:clipboard,bubbles:true,cancelable:true});
        f.editor.dispatchEvent(event);equal(clipboard.getData('text/plain'),value);
    });
    test('wrapped code lines maintain their indentation without changing copyable text', async context => {
        const line='    '+('abcdefghij '.repeat(12))+'tail';
        const f=prototype('```\n'+line+'\n```');f.field.style.width='250px';context.mount(f.field);await f.mount();
        const span=f.root.querySelector('.packdown-code-line');
        const style=getComputedStyle(span);
        equal(style.whiteSpace,'pre-wrap');
        equal(Math.abs(parseFloat(style.paddingInlineStart)+parseFloat(style.textIndent))<.1,true);
        equal(parseFloat(style.paddingInlineStart)>0,true);
        const range=document.createRange();range.selectNodeContents(span);
        const rects=[...range.getClientRects()].filter(r=>r.width>1);
        equal(new Set(rects.map(r=>Math.round(r.top))).size>1,true);
        equal(rects.slice(1).some(r=>r.left>=span.getBoundingClientRect().left+parseFloat(style.paddingInlineStart)-1),true);
        equal(range.toString(),line+'\n');
    });
    test('typing backticks creates inline code and leaves the following text outside it', async context => {
        const f=await fixture(context,'');
        f.editor.focus();select(f.editor.querySelector('p'),0);
        insert('`42');insert('`');await new Promise(resolve=>setTimeout(resolve,60));
        equal(f.editor.querySelector('code')?.textContent,'42',f.editor.innerHTML);
        insert(' after');equal(f.output.value,'`42` after',f.editor.innerHTML);
    });
    test('typing a fence creates a code block, Enter and paste preserve indentation and undo', async context => {
        const f=prototype('');context.mount(f.field);await f.mount();
        const editor=f.root.querySelector('[data-markdown-editor]');
        editor.focus();select(editor.querySelector('p'),0);
        insert('```swift');enter(editor);
        let code=editor.querySelector('pre > code');equal(code?.className,'language-swift',editor.innerHTML);
        insert('let x = 42');equal(f.field.value,'```swift\nlet x = 42\n```',editor.innerHTML);
        enter(editor);insert('    next');
        equal(f.field.value,'```swift\nlet x = 42\n    next\n```',editor.innerHTML);
        equal(editor.querySelectorAll('pre').length,1);
        const clipboard=new DataTransfer();clipboard.setData('text/plain','\n\t"string"\n  123');
        editor.dispatchEvent(new ClipboardEvent('paste',{clipboardData:clipboard,bubbles:true,cancelable:true}));
        equal(f.field.value,'```swift\nlet x = 42\n    next\n\t"string"\n  123\n```',editor.innerHTML);
        document.execCommand('undo',false,'');
        equal(f.field.value,'```swift\nlet x = 42\n    next\n```',editor.innerHTML);
        code=editor.querySelector('pre > code');
        equal(code?.textContent.includes('    next'),true);
    });
    test('typing a closing fence exits a rich code block', async context => {
        const f=prototype('```\nabc\n```');context.mount(f.field);await f.mount();
        const editor=f.root.querySelector('[data-markdown-editor]'),code=editor.querySelector('pre > code');
        code.focus();window.getSelection().collapse(...f.field.codePoint(code,code.textContent.length));
        insert('```');enter(editor);insert('After');
        equal(f.field.value,'```\nabc\n```\n\nAfter',editor.innerHTML);
    });
    test('paragraph spacing ignores formatting newlines and preserves editable spaces', async context => {
        const source = 'First  paragraph.\n\nSecond paragraph.';
        const f = await fixture(context,source);
        const [first,second] = f.editor.querySelectorAll('p');
        const gap = (above,below) => below.getBoundingClientRect().top - above.getBoundingClientRect().bottom;
        equal(getComputedStyle(f.editor).whiteSpace,'normal');
        equal(getComputedStyle(first).whiteSpace,'pre-wrap');
        equal(Math.abs(gap(first,second)-parseFloat(getComputedStyle(first).marginBottom))<.1,true);
        equal(f.output.value,source);
        first.style.setProperty('--markdown-paragraph-margin','9px');
        equal(Math.abs(gap(first,second)-9)<.1,true);
        f.editor.focus();
        select(first.firstChild,first.textContent.length);
        insert('  Extra');
        equal(f.output.value,'First  paragraph.  Extra\n\nSecond paragraph.');
        enter(f.editor);
        insert('New paragraph.');
        const paragraphs = f.editor.querySelectorAll('p');
        equal(paragraphs.length,3);
        equal(Math.abs(gap(paragraphs[1],paragraphs[2])-parseFloat(getComputedStyle(paragraphs[1]).marginBottom))<.1,true);
        equal(f.output.value,'First  paragraph.  Extra\n\nNew paragraph.\n\nSecond paragraph.');
    });
    test('Enter creates another paragraph; Shift-Enter creates an explicit hard break', async context => {
        const f = await fixture(context,'Alpha');
        f.editor.focus();
        select(f.editor.querySelector('p').firstChild,5);
        enter(f.editor);
        insert('Beta');
        enter(f.editor,true);
        insert('Gamma');
        equal(f.output.value,'Alpha\n\nBeta  \nGamma');
        equal(f.editor.querySelectorAll('p').length,2);
        equal(f.editor.innerText.includes('Beta\nGamma'),true);
    });
    test('toolbar applies bold and remains open until explicitly dismissed', async context => {
        const f = await fixture(context,'Alpha Beta');
        const menu = f.root.querySelector('[data-markdown-menu]');
        const trigger = f.root.querySelector('[data-markdown-action=menu]');
        f.editor.focus(); select(f.editor.querySelector('p').firstChild,6,10);
        trigger.click(); equal(menu.hidden,false);
        menu.querySelector('[data-markdown-action=bold]').click();
        equal(menu.hidden,false);
        equal(f.output.value,'Alpha **Beta**');
        equal(f.editor.querySelector('b,strong').textContent,'Beta');
        const outside=document.createElement('button');
        f.root.closest('packdown-editor').after(outside);
        outside.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
        outside.focus();
        equal(menu.hidden,false);
        f.editor.focus();
        equal(menu.hidden,false);
        f.editor.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
        equal(menu.hidden,true);
        trigger.click(); equal(menu.hidden,false);
        trigger.click(); equal(menu.hidden,true);
    });
    test('bold selection and caret use a stationary inverted button with a quick fade', async context => {
        const f=prototype('Plain **bold** text');
        context.mount(f.field); await f.mount();
        const trigger=f.root.querySelector('[data-markdown-action=menu]');
        trigger.click();
        const bold=f.root.querySelector('[data-markdown-menu] [data-markdown-action=bold]');
        const icon=bold.querySelector('svg');
        const toolbar=f.root.querySelector('[data-markdown-toolbar]');
        const pressed=()=>bold.getAttribute('aria-pressed');
        const box=()=>JSON.stringify(bold.getBoundingClientRect().toJSON());
        const changeSelection=(node,start,end=start)=>{
            select(node,start,end);
            document.dispatchEvent(new Event('selectionchange'));
        };
        const settle=async()=>{
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            await Promise.allSettled(f.root.getAnimations({subtree:true}).map(animation=>animation.finished));
        };
        await settle();
        f.field.editor.focus();
        const plain=f.field.editor.querySelector('p').firstChild;
        const strong=f.field.editor.querySelector('strong').firstChild;
        changeSelection(plain,1); await settle();
        equal(pressed(),'false');
        equal(getComputedStyle(bold,'::before').opacity,'0');
        const before=box();
        const expectedDuration=matchMedia('(prefers-reduced-motion: reduce)').matches?'0s':'0.12s';
        equal(getComputedStyle(bold,'::before').transitionDuration,expectedDuration);
        changeSelection(strong,0,4); await settle();
        equal(pressed(),'true');
        equal(f.root.querySelector('[data-markdown-floating]'),null);
        equal(getComputedStyle(bold,'::before').opacity,'1');
        equal(getComputedStyle(icon).color,getComputedStyle(toolbar).backgroundColor);
        equal(box(),before);
        changeSelection(strong,2); await settle();
        equal(pressed(),'true');
        changeSelection(plain,1); await settle();
        equal(pressed(),'false');
        equal(getComputedStyle(bold,'::before').opacity,'0');
        equal(getComputedStyle(icon).color,getComputedStyle(toolbar).color);
        equal(box(),before);
        equal(f.field.value,'Plain **bold** text');
    });

    test('typing paired bold markers applies formatting, and the attached toolbar can remove it', async context => {
        const f = await fixture(context,'Before ');
        f.editor.focus(); select(f.editor.querySelector('p').firstChild,7);
        // Individual native insertions trigger the same input events as typing.
        for (const char of '**word**') insert(char);
        await new Promise(resolve => setTimeout(resolve, 40));
        equal(f.editor.querySelector('strong,b')?.textContent,'word');
        equal(f.output.value,'Before **word**');
        const word=f.editor.querySelector('strong,b').firstChild;
        select(word,0,4);
        document.dispatchEvent(new Event('selectionchange'));
        equal(f.root.querySelector('[data-markdown-floating]'),null);
        f.root.querySelector('[data-markdown-action=menu]').click();
        f.root.querySelector('[data-markdown-action=bold]').click();
        equal(f.output.value,'Before word');
    });

    test('the editor has a Markdown value and submits through its named textarea', async context => {
        const form = document.createElement('form');
        const f = prototype('First');
        form.append(f.field);
        context.mount(form);
        await f.mount();
        equal(f.field.value,'First');
        equal(new FormData(form).get('markdown'),'First');
        equal(new FormData(form).getAll('markdown').length,1);
        f.field.value = 'Set **bold**';
        equal(f.field.value,'Set **bold**');
        equal(f.root.querySelector('strong').textContent,'bold');
        equal(new FormData(form).get('markdown'),'Set **bold**');
        f.field.setAttribute('disabled','');
        equal(new FormData(form).has('markdown'),false);
        equal(f.root.querySelector('[data-markdown-editor]').contentEditable,'false');
    });

    test('paired content themes follow browser preference and live changes without altering Markdown', async context => {
        const original = window.matchMedia;
        const query = new EventTarget();
        query.matches = false;
        query.media = '(prefers-color-scheme: dark)';
        window.matchMedia = value => value === query.media ? query : original.call(window,value);
        const f = prototype('**Before**');
        f.field.contentThemes = {
            light:{background:'#fff9e9',color:'#331d13',font:'18px/1.6 Georgia,serif',padding:'20px',paragraphMargin:'17px'},
            dark:{background:'#241a17',color:'#f5e6d6',padding:'24px',paragraphMargin:'21px'}
        };
        try {
            context.mount(f.field);
            await f.mount();
            const editor = f.field.editor;
            const toolbar = f.root.querySelector('[data-markdown-menu]');
            const toolbarColor = getComputedStyle(toolbar).color;
            equal(editor.dataset.contentColorScheme,'light');
            equal(getComputedStyle(f.field).backgroundColor,'rgb(255, 249, 233)');
            equal(getComputedStyle(editor).backgroundColor,'rgba(0, 0, 0, 0)');
            equal(getComputedStyle(f.root).backgroundColor,'rgba(0, 0, 0, 0)');
            equal(getComputedStyle(f.field.sourceEditor).backgroundColor,'rgba(0, 0, 0, 0)');
            equal(getComputedStyle(editor).color,'rgb(51, 29, 19)');
            equal(getComputedStyle(editor).paddingTop,'20px');
            equal(getComputedStyle(editor.querySelector('p')).marginBottom,'17px');
            query.matches = true;
            query.dispatchEvent(new Event('change'));
            equal(editor.dataset.contentColorScheme,'dark');
            equal(getComputedStyle(f.field).backgroundColor,'rgb(36, 26, 23)');
            equal(getComputedStyle(editor).backgroundColor,'rgba(0, 0, 0, 0)');
            equal(getComputedStyle(editor).color,'rgb(245, 230, 214)');
            equal(getComputedStyle(editor).fontSize,'18px');
            equal(getComputedStyle(editor).paddingTop,'24px');
            equal(getComputedStyle(editor.querySelector('p')).marginBottom,'21px');
            equal(getComputedStyle(toolbar).color,toolbarColor);
            equal(f.field.value,'**Before**');
            query.matches = false;
            query.dispatchEvent(new Event('change'));
            equal(editor.dataset.contentColorScheme,'light');
            equal(getComputedStyle(f.field).backgroundColor,'rgb(255, 249, 233)');
            equal(getComputedStyle(editor).color,'rgb(51, 29, 19)');
            equal(f.field.value,'**Before**');
        } finally {
            f.field.remove();
            window.matchMedia = original;
        }
    });

    test('the default size and both resize dimensions respect available width', async context => {
        const host = document.createElement('div');
        host.style.width = '850px';
        const f = prototype('Resize me');
        host.append(f.field);
        context.mount(host);
        await f.mount();
        equal(f.field.getBoundingClientRect().width,560);
        equal(getComputedStyle(f.field).resize,'both');
        equal(getComputedStyle(f.field).boxSizing,'border-box');
        // Native CSS resizing updates the dimensions on the element.
        f.field.style.width = '680px';
        f.field.style.height = '300px';
        equal(f.field.getBoundingClientRect().width,680);
        equal(f.field.getBoundingClientRect().height,300);
        const toolbar = f.root.querySelector('[data-markdown-toolbar]');
        equal(f.field.editor.getBoundingClientRect().height >= 240,true);
        equal(Math.abs(f.field.editor.getBoundingClientRect().bottom - f.field.getBoundingClientRect().bottom) <= 2,true);
        equal(Math.abs(f.field.editor.getBoundingClientRect().top-toolbar.getBoundingClientRect().top)<1,true);
        host.style.width = '320px';
        equal(f.field.getBoundingClientRect().width,320);
        equal(f.field.value,'Resize me');
    });

    test('toolbar switch changes between rich and source modes without mutating or reserializing source', async context => {
        const f = prototype('Before __bold__  \nLine');
        const form = document.createElement('form');
        form.append(f.field);
        context.mount(form);
        await f.mount();
        let edits = 0;
        f.field.addEventListener('input', () => edits++);
        const menu = f.root.querySelector('[data-markdown-menu]');
        const trigger = f.root.querySelector('[data-markdown-action=menu]');
        const mode = f.field.modeSwitch;
        const choose = value => {
            if (menu.hidden) trigger.click();
            mode.querySelector('button[value="' + value + '"]').click();
            equal(menu.hidden,false);
        };
        equal(mode.value,'rich');
        choose('markdown');
        equal(f.field.sourceEditor.hidden,false);
        equal(f.field.editor.hidden,true);
        equal(f.field.sourceEditor.value,'Before __bold__  \nLine');
        equal(new FormData(form).get('markdown'),'Before __bold__  \nLine');
        equal(document.activeElement,f.field.sourceEditor);
        equal(edits,0);
        choose('rich');
        equal(f.field.editor.hidden,false);
        equal(f.field.sourceEditor.hidden,true);
        equal(f.field.value,'Before __bold__  \nLine');
        equal(edits,0);
        choose('markdown');
        f.field.sourceEditor.value='New **bold**  \nNext';
        f.field.sourceEditor.dispatchEvent(new Event('input',{bubbles:true}));
        equal(new FormData(form).get('markdown'),'New **bold**  \nNext');
        equal(edits,1);
        choose('rich');
        equal(f.field.editor.querySelector('strong').textContent,'bold');
        equal(f.field.editor.querySelector('br').tagName,'BR');
        equal(f.field.value,'New **bold**  \nNext');
        equal(edits,1);
        equal(document.activeElement,f.field.editor);
    });

    test('standalone editor uses browser-native colours and focus without host styles', async context => {
        const frame=document.createElement('iframe');
        frame.style.width='700px';
        frame.style.height='320px';
        const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
        frame.srcdoc=`<!doctype html><html><head></head><body>
            <textarea id="native">Text</textarea>
            <packdown-editor preference-key="" value="**Text**"></packdown-editor>
            <script>
            window.ready=import('/assets/Editor.js')
                .then(()=>document.querySelector('packdown-editor').ready);
            </script></body></html>`;
        context.mount(frame); await loaded; await frame.contentWindow.ready;
        const doc=frame.contentDocument, css=frame.contentWindow.getComputedStyle.bind(frame.contentWindow);
        const field=doc.querySelector('packdown-editor'),native=doc.querySelector('#native');
        const toolbar=field.root.querySelector('[data-markdown-toolbar]');
        const trigger=toolbar.querySelector('[data-markdown-action=menu]');
        equal(field.active,true);
        equal(field.root.querySelector('[data-markdown-menu]').hidden,false);
        const nativeButton=doc.createElement('button');nativeButton.textContent='Button';doc.body.append(nativeButton);
        for(const scheme of ['light','dark']) {
            doc.documentElement.style.colorScheme=scheme;
            equal(css(field).backgroundColor,css(native).backgroundColor);
            equal(css(field).color,css(native).color);
            equal(css(toolbar).backgroundColor,scheme==='light'?css(nativeButton).backgroundColor:css(field).borderTopColor);
            equal(css(field.root.querySelector('[data-markdown-mode-highlight]')).color,css(toolbar).backgroundColor);
            equal(css(toolbar).borderTopRightRadius,'1px');
            equal(css(toolbar).color,css(nativeButton).color);
            equal(css(field).borderTopWidth,'1px');
            const border=css(field).borderTopColor;
            field.editor.focus();
            equal(css(field).outlineStyle,'auto');
            equal(css(field).boxShadow,'none');
            equal(css(field.editor).outlineStyle,'none');
            equal(css(field).borderTopColor,border);
            field.mode='markdown';
            equal(css(field).outlineStyle,'auto');
            equal(css(field.sourceEditor).outlineStyle,'none');
            field.sourceEditor.blur();
            equal(css(field).outlineStyle,'none');
            field.mode='rich';
            field.editor.blur();
        }
        field.style.setProperty('--markdown-toolbar-background','#234567');
        field.style.setProperty('--markdown-toolbar-color','#ffffff');
        field.style.setProperty('--markdown-frame-color','#777777');
        field.style.setProperty('--markdown-focus-border','#abcdef');
        field.style.setProperty('--markdown-focus-shadow','0 0 1px 1.5px #abcdef');
        field.style.setProperty('--markdown-focus-outline','none');
        equal(css(toolbar).backgroundColor,'rgb(35, 69, 103)');
        equal(css(toolbar).color,'rgb(255, 255, 255)');
        field.editor.focus();
        equal(css(field).borderTopColor,'rgb(171, 205, 239)');
        equal(css(field).boxShadow,'rgb(171, 205, 239) 0px 0px 1px 1.5px');
        equal(css(field).outlineStyle,'none');
        trigger.click();
        equal(field.root.querySelector('[data-markdown-menu]').hidden,true);
        trigger.click();
        equal(field.root.querySelector('[data-markdown-menu]').hidden,false);
        field.modeSwitch.querySelector('button[value=markdown]').click();
        equal(field.mode,'markdown');
        equal(field.value,'**Text**');
    });

    test('toolbar is flush except where the visible focus ring needs clearance', async context => {
        const f=prototype('Focus clearance');
        context.mount(f.field); await f.mount();
        const toolbar=f.root.querySelector('[data-markdown-toolbar]');
        const trigger=toolbar.querySelector('[data-markdown-action=menu]');
        const menu=f.root.querySelector('[data-markdown-menu]');
        trigger.click();
        await Promise.allSettled(toolbar.getAnimations({subtree:true}).map(animation=>animation.finished));
        equal(menu.hidden,false);
        const geometry=()=>JSON.stringify([toolbar.getBoundingClientRect().toJSON(),trigger.getBoundingClientRect().toJSON()]);
        f.field.editor.blur();
        const before=geometry();
        equal(getComputedStyle(toolbar).clipPath,'none');
        equal(getComputedStyle(toolbar).borderTopRightRadius,'1px');
        f.field.editor.focus();
        equal(getComputedStyle(toolbar).clipPath.startsWith('inset(1px 1px 0px'),true);
        equal(geometry(),before);
        equal(f.field.scrollWidth,f.field.clientWidth);
        f.field.editor.blur();
        equal(getComputedStyle(toolbar).clipPath,'none');
        equal(geometry(),before);
    });

    test('editing uses an accent border and outside shadow without changing field geometry', async context => {
        const f=prototype('Focus');
        f.field.style.colorScheme='dark';
        for (const [key,value] of Object.entries({
            '--markdown-frame-color':'#5a3c35',
            '--markdown-border-radius':'4px',
            '--markdown-toolbar-background':'#5a3c35',
            '--markdown-toolbar-color':'#f0e8df',
            '--markdown-focus-border':'#e8bd75',
            '--markdown-focus-outline':'none',
            '--markdown-focus-shadow':'0 0 1px 1.5px #e8bd75',
        })) f.field.style.setProperty(key,value);
        context.mount(f.field);
        await f.mount();
        try {
            const field=f.field;
            const border=getComputedStyle(field).border;
            const toolbar=f.root.querySelector('[data-markdown-toolbar]');
            const toolbarColor=getComputedStyle(toolbar).backgroundColor;
            equal(toolbarColor,'rgb(90, 60, 53)');
            equal(getComputedStyle(toolbar).color,'rgb(240, 232, 223)');
            equal(getComputedStyle(field).borderTopColor,toolbarColor);
            equal(getComputedStyle(field).borderTopLeftRadius,'4px');
            equal(getComputedStyle(toolbar).borderTopRightRadius,'3px');
            equal(getComputedStyle(f.root.querySelector('[data-markdown-mode-highlight]')).color,toolbarColor);
            const size=[field.getBoundingClientRect().width,field.getBoundingClientRect().height];
            const assertRing=()=>{
                equal(getComputedStyle(field).boxShadow,'rgb(232, 189, 117) 0px 0px 1px 1.5px');
                equal(getComputedStyle(field).borderTopColor,'rgb(232, 189, 117)');
                equal(getComputedStyle(field).borderTopWidth,'1px');
                equal(getComputedStyle(toolbar).backgroundColor,toolbarColor);
                equal(field.getBoundingClientRect().width,size[0]);
                equal(field.getBoundingClientRect().height,size[1]);
            };
            equal(getComputedStyle(field).boxShadow,'none');
            field.editor.focus(); assertRing();
            equal(getComputedStyle(field.editor).outlineStyle,'none');
            field.mode='markdown'; assertRing();
            equal(getComputedStyle(field.sourceEditor).outlineStyle,'none');
            f.root.querySelector('[data-markdown-action=menu]').click();
            assertRing();
            field.sourceEditor.blur();
            equal(getComputedStyle(field).boxShadow,'none');
            equal(getComputedStyle(field).border,border);
        } finally { f.field.remove(); }
    });

    test('editor mode uses SVG icons and its own neutral toolbar palette', async context => {
        const f=prototype('**Text**');
        context.mount(f.field); await f.mount();
        const sw=f.field.modeSwitch;
        const buttons=[...sw.querySelectorAll('button')];
        const toolbar=f.root.querySelector('[data-markdown-toolbar]');
        equal(buttons.length,2);
        const frame=sw.querySelector('[data-markdown-mode-frame]');
        const trigger=f.root.querySelector('[data-markdown-action=menu]');
        const settle=async()=>{
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            await Promise.allSettled(f.root.getAnimations({subtree:true}).map(animation=>animation.finished));
        };
        equal(frame.childElementCount,0);
        equal(getComputedStyle(frame).borderTopStyle,'solid');
        equal(getComputedStyle(frame).borderTopWidth,getComputedStyle(frame).borderLeftWidth);
        equal(getComputedStyle(frame).borderTopWidth,getComputedStyle(frame).borderRightWidth);
        equal(getComputedStyle(frame).borderTopWidth,getComputedStyle(frame).borderBottomWidth);
        trigger.click(); await settle();
        equal(getComputedStyle(frame).color,getComputedStyle(toolbar).color);
        equal(getComputedStyle(sw).borderTopWidth,'0px');
        equal(getComputedStyle(buttons[1]).borderLeftWidth,'0px');
        const switchRect=frame.getBoundingClientRect();
        const switchHit=sw.getBoundingClientRect();
        equal(Math.abs(switchRect.height-parseFloat(getComputedStyle(document.documentElement).fontSize)*21/16)<.1,true);
        equal(Math.abs(switchRect.width/switchRect.height-406/128)<.04,true);
        equal(switchHit.width>switchRect.width,true);
        equal(switchHit.height>switchRect.height,true);
        equal(Math.abs(buttons[0].getBoundingClientRect().height-switchHit.height)<1,true);
        equal(Math.abs(buttons[1].getBoundingClientRect().height-switchHit.height)<1,true);
        equal(Math.abs(buttons[0].getBoundingClientRect().right-buttons[1].getBoundingClientRect().left)<1,true);
        equal(Math.abs(buttons[1].querySelector('svg').getBoundingClientRect().height-switchRect.height)<1,true);
        const markdownSvg=buttons[1].querySelector('svg');
        equal(Math.abs(markdownSvg.getBoundingClientRect().width/switchRect.height-208/128)<.01,true);
        equal(markdownSvg.querySelector('path').getAttribute('transform'),'translate(30 30)');
        equal(Math.abs((markdownSvg.querySelector('path').getBoundingClientRect().left-markdownSvg.getBoundingClientRect().left)/switchRect.height-30/128)<.01,true);
        equal(buttons[0].getAttribute('aria-label'),'Rich Text');
        equal(buttons[1].getAttribute('aria-label'),'Markdown');
        for (const button of buttons) {
            const icon=button.querySelector('svg');
            equal(icon.getAttribute('viewBox'),'0 0 208 128');
            equal(icon.querySelectorAll('path').length,1);
            equal(icon.querySelector('path').getAttribute('fill'),'currentColor');
            equal(icon.querySelector('text'),null);
            equal(button.textContent,'');
        }
        const highlight=sw.querySelector('[data-markdown-mode-highlight]');
        const copies=[...highlight.querySelectorAll('[data-mode-copy] svg')];
        equal(copies.length,2);
        const outlineInk=getComputedStyle(frame).color;
        equal(getComputedStyle(highlight).backgroundColor,outlineInk);
        equal(getComputedStyle(highlight).color===outlineInk,false);
        for (let i=0;i<2;i++) {
            equal(getComputedStyle(buttons[i]).color,outlineInk);
            equal(copies[i].querySelector('path').getAttribute('d'),buttons[i].querySelector('path').getAttribute('d'));
            equal(Math.abs(copies[i].getBoundingClientRect().left-buttons[i].querySelector('svg').getBoundingClientRect().left)<.1,true);
            equal(Math.abs(copies[i].getBoundingClientRect().top-buttons[i].querySelector('svg').getBoundingClientRect().top)<.1,true);
        }
        equal(buttons[1].querySelector('path').getAttribute('d'),'M0 68V0H20L40 25 60 0H80V68H60V29L40 54 20 29V68Z M125 68 95 35H115V0H135V35H155Z');
        const richClip=getComputedStyle(highlight).clipPath;
        buttons[1].click();
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            await new Promise(resolve=>setTimeout(resolve,75));
            equal(getComputedStyle(highlight).clipPath!==richClip,true);
            const transition=highlight.getAnimations().find(a=>a.transitionProperty==='clip-path');
            equal(Boolean(transition),true);
            for(let i=0;i<2;i++) equal(Math.abs(copies[i].getBoundingClientRect().left-buttons[i].querySelector('svg').getBoundingClientRect().left)<.1,true);
        }
        await settle();
        const markdownClip=getComputedStyle(highlight).clipPath;
        equal(markdownClip!==richClip,true);
        equal(f.field.mode,'markdown');
        equal(f.field.value,'**Text**');
        equal(getComputedStyle(buttons[0]).color,outlineInk);
        equal(getComputedStyle(buttons[1]).color,outlineInk);
        trigger.click(); await settle();
        equal(buttons[0].getBoundingClientRect().width,0);
        equal(buttons[1].getBoundingClientRect().width,trigger.getBoundingClientRect().width);
        const collapsedClip=getComputedStyle(highlight).clipPath;
        equal(/^inset\([^ ]+ [^ ]+ [^ ]+ calc\(100%/.test(collapsedClip),true);
        equal(collapsedClip!==markdownClip,true);
        // Markdown retracts to the right edge of the outline.
        equal(collapsedClip.includes('100%'),true);
        trigger.click(); await settle();
        equal(getComputedStyle(highlight).clipPath,markdownClip);
        equal(getComputedStyle(f.root.querySelector('[data-markdown-menu] [data-markdown-action=bold]')).display!=='none',true);
        const aaInk=buttons[0].querySelector('svg path').getBoundingClientRect();
        const aaSegment=buttons[0].querySelector('svg').getBoundingClientRect();
        const mdInk=buttons[1].querySelector('svg path').getBoundingClientRect();
        equal(Math.abs((aaInk.left+aaInk.right)/2-(aaSegment.left+aaSegment.right)/2)<.1,true);
        equal(aaInk.width<mdInk.width,true);
        equal(Math.abs(aaInk.top-mdInk.top)<.1,true);
        equal(Math.abs(aaInk.height-mdInk.height)<.1,true);
        const boldButtons=[...f.root.querySelectorAll('[data-markdown-action=bold]')];
        equal(boldButtons.length,1);
        for (const button of boldButtons) {
            const icon=button.querySelector('svg[data-markdown-bold-icon]');
            equal(icon.getAttribute('viewBox'),'0 0 62.11 68');
            equal(icon.querySelector('text'),null);
            equal(button.textContent,'');
            equal(icon.getAttribute('aria-hidden'),'true');
            equal(Math.abs(parseFloat(getComputedStyle(icon).height)-mdInk.height)<.1,true);
        }
    });

    test('collapsed mode segment expands by sliding real controls with no fades and a right-anchored hit area', async context => {
        const host=document.createElement('div');
        host.style.width='850px';
        const f=prototype('Toolbar');
        host.append(f.field); context.mount(host); await f.mount();
        const toolbar=f.root.querySelector('[data-markdown-toolbar]');
        const trigger=f.root.querySelector('[data-markdown-action=menu]');
        const menu=f.root.querySelector('[data-markdown-menu]');
        const chevron=trigger.querySelector('[data-markdown-chevron]');
        const actions=menu.querySelector('[data-markdown-actions]');
        const formatting=menu.querySelector('[data-markdown-formatting]');
        const bold=formatting.querySelector('[data-markdown-action=bold]');
        const sw=f.field.modeSwitch;
        const frame=sw.querySelector('[data-markdown-mode-frame]');
        const highlight=sw.querySelector('[data-markdown-mode-highlight]');
        const assertEdge=(mode,collapsed=false)=>{
            const clip=getComputedStyle(highlight).clipPath;
            const insets=clip.split(' round ')[0].slice(6).match(/calc\([^)]*\)|[\d.]+(?:px|%)/g);
            equal(insets[mode==='rich'?3:1],insets[0]);
            if(collapsed) equal(insets[mode==='rich'?1:3].includes('100%'),true);
        };
        const settle=async()=>{
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            await Promise.allSettled(f.root.getAnimations({subtree:true}).map(animation=>animation.finished));
        };
        const opacity=node=>Number(getComputedStyle(node).opacity);
        const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
        const rect=node=>node.getBoundingClientRect();
        const near=(a,b)=>equal(Math.abs(a-b)<1,true);
        const hitRect=()=>JSON.stringify([rect(trigger).right,rect(trigger).y,rect(trigger).height]);
        const toolbarColor=getComputedStyle(toolbar).backgroundColor;
        for (const width of ['600px','320px']) {
            f.field.style.width=width;
            const narrow=width==='320px' || matchMedia('(max-width:640px)').matches;
            for (const mode of ['rich','markdown']) {
                f.field.mode=mode;
                await settle();
                const active=sw.querySelector('button[aria-checked=true]');
                const inactive=sw.querySelector('button[aria-checked=false]');
                const icon=active.querySelector('svg');
                equal(getComputedStyle(toolbar).position,'absolute');
                equal(getComputedStyle(toolbar).backgroundColor,toolbarColor);
                equal(getComputedStyle(toolbar).clipPath.startsWith('inset(1px 1px 0px'),f.field.matches(':focus-within'));
                equal(f.field.scrollWidth,f.field.clientWidth);
                near(rect(toolbar).right,rect(f.field).right-1);
                near(rect(toolbar).top,rect(f.field).top+1);
                near(rect(f.field.editor.hidden?f.field.sourceEditor:f.field.editor).top,rect(toolbar).top);
                equal(menu.hidden,true);
                assertEdge(mode,true);
                equal(actions.inert,true);
                near(rect(toolbar).width,rect(trigger).width);
                near(rect(toolbar).height,rect(trigger).height);
                near(rect(sw).width,rect(trigger).width);
                near(rect(frame).width/rect(frame).height,208/128);
                near(rect(inactive).width,0);
                equal(rect(chevron).left>=rect(trigger).right,true);
                equal(opacity(icon),1);equal(opacity(actions),1);
                const target=hitRect(), closedIcon=rect(icon).left, closedChevron=rect(chevron).left;
                const closedWidth=rect(trigger).width;
                const editor=f.field.editor.hidden?f.field.sourceEditor:f.field.editor;
                const editorTop=rect(editor).top;
                trigger.click();
                if (!reduced) {
                    await new Promise(resolve=>setTimeout(resolve,85));
                    assertEdge(mode);
                    equal(rect(icon).left<closedIcon-1,true);
                    equal(rect(inactive).width>0,true);
                    equal(rect(chevron).left<closedChevron-1,true);
                    for (const node of [icon,inactive.querySelector('svg'),actions,bold,chevron,frame]) equal(opacity(node),1);
                    equal(hitRect(),target);
                }
                await settle();
                const openIcon=rect(icon).left,openChevron=rect(chevron).left;
                equal(menu.hidden,false);
                assertEdge(mode);
                equal(actions.inert,false);
                equal(rect(trigger).width<closedWidth,true);
                near(rect(frame).width/rect(frame).height,406/128);
                near(rect(sw).right,rect(trigger).left);
                near((rect(chevron).left+rect(chevron).right)/2,(rect(trigger).left+rect(trigger).right)/2);
                near((rect(chevron).top+rect(chevron).bottom)/2,(rect(trigger).top+rect(trigger).bottom)/2);
                equal(hitRect(),target);
                near(rect(editor).top,editorTop);
                if (narrow) {
                    near(rect(formatting).top,rect(sw).bottom);
                    near(rect(toolbar).height,2*rect(trigger).height);
                } else {
                    near(rect(formatting).right,rect(sw).left);
                    near(rect(toolbar).height,rect(trigger).height);
                }
                trigger.click();
                if (!reduced) {
                    await new Promise(resolve=>setTimeout(resolve,85));
                    assertEdge(mode);
                    equal(rect(icon).left>openIcon+1,true);
                    equal(rect(chevron).left>openChevron+1,true);
                    equal(actions.inert,true);
                    for (const node of [icon,inactive.querySelector('svg'),actions,bold,chevron,frame]) equal(opacity(node),1);
                    equal(hitRect(),target);
                }
                await settle();
                assertEdge(mode,true);
                near(rect(icon).left,closedIcon);
                near(rect(chevron).left,closedChevron);
                near(rect(inactive).width,0);
                near(rect(trigger).width,closedWidth);
                near(rect(toolbar).width,rect(trigger).width);
                near(rect(toolbar).height,rect(trigger).height);
                equal(hitRect(),target);
            }
        }
    });

    test('holding Shift slows toolbar and mode highlight animations without changing their endpoints', async context => {
        const f=prototype('Toolbar');
        context.mount(f.field); await f.mount();
        const menu=f.root.querySelector('[data-markdown-menu]');
        const trigger=f.root.querySelector('[data-markdown-action=menu]');
        const toolbar=f.root.querySelector('[data-markdown-toolbar]');
        const highlight=f.field.modeSwitch.querySelector('[data-markdown-mode-highlight]');
        const shiftClick=node=>node.dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:true}));
        const finish=()=>toolbar.getAnimations({subtree:true}).forEach(animation=>animation.finish());
        const duration=()=>getComputedStyle(highlight).transitionDuration;
        const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
        shiftClick(trigger);
        equal(menu.hidden,false);
        equal(duration(),reduced?'0s':'2s');
        finish();
        shiftClick(f.field.modeSwitch.querySelector('button[value=markdown]'));
        equal(f.field.mode,'markdown');
        equal(menu.hidden,false);
        equal(duration(),reduced?'0s':'2s');
        finish();
        shiftClick(trigger);
        equal(menu.hidden,true);
        equal(duration(),reduced?'0s':'2s');
        finish();
        trigger.click();
        equal(menu.hidden,false);
        equal(duration(),reduced?'0s':'0.2s');
    });

    test('browser preferences remember the last mode and toolbar state without changing document content', async context => {
        const key='markdown-editor.test.preferences.v1';
        const previous=localStorage.getItem(key);
        localStorage.removeItem(key);
        const create=async source=>{
            const f=prototype(source);
            delete f.field.preferenceStorage;
            f.field.setAttribute('preference-key',key);
            context.mount(f.field);
            await f.mount();
            return f;
        };
        const state=f=>!f.root.querySelector('[data-markdown-menu]').hidden;
        const trigger=f=>f.root.querySelector('[data-markdown-action=menu]');
        const choose=(f,mode)=>f.field.modeSwitch.querySelector('button[value='+mode+']').click();
        const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
        try {
            const first=await create('**First**');
            equal(state(first),true);
            equal(first.field.mode,'rich');
            equal(localStorage.getItem(key),null);
            equal(trigger(first).getAttribute('aria-expanded'),'true');
            equal(first.root.querySelector('[data-markdown-actions]').inert,false);
            trigger(first).click(); await flush();
            equal(JSON.parse(localStorage.getItem(key)).toolbarOpen,false);
            trigger(first).click();
            choose(first,'markdown');
            await flush();
            equal(JSON.parse(localStorage.getItem(key)).mode,'markdown');
            equal(JSON.parse(localStorage.getItem(key)).toolbarOpen,true);
            const second=await create('**Second**');
            equal(state(second),true);
            equal(second.field.mode,'markdown');
            equal(second.field.sourceEditor.value,'**Second**');
            equal(second.field.value,'**Second**');
            equal(document.activeElement!==second.field.sourceEditor,true);
            equal(trigger(second).getAttribute('aria-expanded'),'true');
            equal(second.root.querySelector('[data-markdown-actions]').inert,false);
            trigger(second).click(); await flush();
            equal(JSON.parse(localStorage.getItem(key)).toolbarOpen,false);
            equal(JSON.parse(localStorage.getItem(key)).mode,'markdown');
            // A mode change by another existing editor must not overwrite
            // the newer toolbar preference with that editor's old state.
            choose(first,'rich'); await flush();
            equal(JSON.parse(localStorage.getItem(key)).toolbarOpen,false);
            equal(JSON.parse(localStorage.getItem(key)).mode,'rich');
            const third=await create('**Third**');
            equal(state(third),false);
            equal(third.field.mode,'rich');
            equal(third.field.editor.querySelector('strong').textContent,'Third');
            localStorage.setItem(key,'{invalid');
            const malformed=await create('Still editable');
            equal(malformed.field.mode,'rich');
            equal(state(malformed),true);
        } finally {
            if(previous===null)localStorage.removeItem(key);
            else localStorage.setItem(key,previous);
        }
    });

    test('a host can supply its own preference storage or operate without storage', async context => {
        const values=new Map();
        const adapter={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
        const first=prototype('First');
        first.field.preferenceStorage=adapter;
        context.mount(first.field); await first.mount();
        equal(first.root.querySelector('[data-markdown-menu]').hidden,false);
        first.root.querySelector('[data-markdown-action=menu]').click();
        await new Promise(resolve=>setTimeout(resolve,0));
        equal(JSON.parse([...values.values()][0]).toolbarOpen,false);
        first.root.querySelector('[data-markdown-action=menu]').click();
        first.field.modeSwitch.querySelector('button[value=markdown]').click();
        await new Promise(resolve=>setTimeout(resolve,0));
        const second=prototype('Second');
        second.field.preferenceStorage=adapter;
        context.mount(second.field); await second.mount();
        equal(second.field.mode,'markdown');
        equal(second.root.querySelector('[data-markdown-menu]').hidden,false);
        const broken=prototype('Third');
        broken.field.preferenceStorage={getItem(){throw new Error('blocked')},setItem(){throw new Error('blocked')}};
        context.mount(broken.field); await broken.mount();
        equal(broken.field.mode,'rich');
        equal(broken.root.querySelector('[data-markdown-menu]').hidden,false);
        broken.field.modeSwitch.querySelector('button[value=markdown]').click();
        await new Promise(resolve=>setTimeout(resolve,0));
        equal(broken.field.mode,'markdown');
        equal(broken.field.value,'Third');
    });

    test('Markdown mode keeps the rightmost switch and Bold, moves M-arrow into the collapsed toggle, and edits only source', async context => {
        const f=prototype('Alpha Beta');
        context.mount(f.field); await f.mount();
        const trigger=f.root.querySelector('[data-markdown-action=menu]');
        const menu=f.root.querySelector('[data-markdown-menu]');
        const bold=menu.querySelector('[data-markdown-action=bold]');
        const settle=async()=>{
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            await Promise.allSettled(f.root.getAnimations({subtree:true}).map(animation=>animation.finished));
        };
        trigger.click(); await settle();
        f.field.modeSwitch.querySelector('button[value=markdown]').click();
        await settle();
        equal(f.field.mode,'markdown');
        equal(menu.hidden,false);
        equal(f.field.modeSwitch.value,'markdown');
        const textarea=f.field.sourceEditor;
        textarea.focus();
        textarea.setSelectionRange(6,10);
        equal(getComputedStyle(bold).display!=='none',true);
        equal(f.field.modeSwitch.querySelector('button[value=markdown] svg').getBoundingClientRect().width>0,true);
        equal(bold.getBoundingClientRect().right<=f.field.modeSwitch.getBoundingClientRect().left+1,true);
        bold.click();
        equal(f.field.value,'Alpha **Beta**');
        equal(textarea.selectionStart,8);
        equal(textarea.selectionEnd,12);
        equal(f.field.editor.querySelector('strong'),null);
        equal(menu.hidden,false);
        equal(bold.getAttribute('aria-pressed'),'true');
        bold.click();
        equal(f.field.value,'Alpha Beta');
        equal(menu.hidden,false);
        textarea.setSelectionRange(6,10);
        textarea.dispatchEvent(new KeyboardEvent('keydown',{key:'b',metaKey:true,bubbles:true,cancelable:true}));
        equal(f.field.value,'Alpha **Beta**');
        textarea.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
        equal(menu.hidden,true);
        trigger.click();
        f.field.mode='rich';
        equal(menu.hidden,false);
        equal(f.field.editor.querySelector('strong')?.textContent,'Beta');
        equal(f.field.modeSwitch.value,'rich');
        equal(f.field.value,'Alpha **Beta**');
    });

    test('toolbar groups follow structural, inline and insertion order with subtle gaps', async context => {
        const f=await fixture(context,'Text');
        const trigger=f.root.querySelector('[data-markdown-action=menu]');
        const formatting=f.root.querySelector('[data-markdown-formatting]');
        trigger.click();
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        await Promise.allSettled(f.root.getAnimations({subtree:true}).map(animation=>animation.finished));
        const order=[...formatting.children].map(node=>node.dataset.markdownAction??'list');
        equal(order.join(','),'heading,list,outdent,indent,bold,italic,strikeThrough,link,image,table');
        const button=action=>formatting.querySelector('[data-markdown-action='+action+']');
        equal(parseFloat(getComputedStyle(button('bold')).marginInlineStart)>0,true);
        equal(parseFloat(getComputedStyle(button('image')).marginInlineStart)>0,true);
        equal(parseFloat(getComputedStyle(button('table')).marginInlineEnd)>0,true);
        equal(parseFloat(getComputedStyle(button('italic')).marginInlineStart),0);
    });

    test('the toolbar float follows its size, wraps top text and scrolls with the document', async context => {
        const source = 'A long line of text that continues beneath the formatting controls. '.repeat(28).trim();
        const f=await fixture(context,source);
        const field=f.root.closest('packdown-editor');
        field.style.height='180px';
        const trigger=f.root.querySelector('[data-markdown-action=menu]');
        const toolbar=f.root.querySelector('[data-markdown-toolbar]');
        const range=document.createRange();
        range.selectNodeContents(f.editor.querySelector('p'));
        const lineRects=()=>[...range.getClientRects()];
        const settle=async()=>{
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            await Promise.allSettled(f.root.getAnimations({subtree:true}).map(animation=>animation.finished));
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        };
        const assertFloat=()=>{
            const rect=toolbar.getBoundingClientRect(), spacer=getComputedStyle(f.editor,'::before');
            equal(spacer.cssFloat,'right');
            equal(Math.abs(parseFloat(spacer.width)-rect.width)<1,true);
            equal(Math.abs(parseFloat(spacer.height)-rect.height)<1,true);
            for(const line of lineRects().filter(line=>line.top<rect.bottom&&line.bottom>rect.top)) {
                equal(line.right<=rect.left+1,true,'Text must not appear beneath toolbar: '+JSON.stringify({line:line.toJSON(),toolbar:rect.toJSON(),spacer: {width:spacer.width,height:spacer.height,marginTop:spacer.marginTop,marginRight:spacer.marginRight}}));
            }
        };
        for (const width of ['600px','400px']) {
            field.style.width=width;
            f.editor.scrollTop=0;
            await settle();
            assertFloat();
            const before=JSON.stringify(lineRects().map(rect=>[rect.x,rect.y,rect.width]));
            trigger.click(); await settle(); assertFloat();
            equal(JSON.stringify(lineRects().map(rect=>[rect.x,rect.y,rect.width]))!==before,true);
            const top=toolbar.getBoundingClientRect().top, firstTop=lineRects()[0].top;
            f.editor.scrollTop=80;
            equal(f.editor.scrollTop>0,true);
            equal(Math.abs(toolbar.getBoundingClientRect().top-top)<1,true);
            equal(lineRects()[0].top<firstTop,true);
            f.editor.scrollTop=0;
            trigger.click(); await settle(); assertFloat();
        }
        equal(f.output.value,source);
        field.mode='markdown';
        const textarea=field.sourceEditor;
        const padding=getComputedStyle(textarea).padding;
        trigger.click(); await settle();
        equal(getComputedStyle(textarea).padding,padding);
        trigger.click(); await settle();
        equal(getComputedStyle(textarea).padding,padding);
    });

    test('different callers can independently style their content area', async context => {
        const f = await fixture(context,'First','show-description');
        const other=prototype('Second','default'); f.root.closest("packdown-editor").after(other.field);
        try {
            await other.mount();
            const alternative=other.root.querySelector('[data-markdown-editor]');
            equal(f.editor.dataset.renderTheme,'show-description');
            equal(getComputedStyle(f.editor.closest('packdown-editor')).backgroundColor,'rgb(255, 249, 233)');
            equal(getComputedStyle(f.editor).backgroundColor,'rgba(0, 0, 0, 0)');
            equal(getComputedStyle(f.editor).padding,getComputedStyle(alternative).padding);
            equal(getComputedStyle(f.editor.querySelector('p')).marginBottom,
                getComputedStyle(f.editor).fontSize);
            equal(alternative.dataset.renderTheme,'default');
            equal(getComputedStyle(f.editor).color === getComputedStyle(alternative).color,false);
            equal(f.output.value,'First');
        } finally {other.field.remove();}
    });

    test('a host can supply its own synchronous mount callback', async context => {
        const f = prototype('**Hosted**');
        const calls = [];
        f.field.mountEditor = (root, options) => {
            calls.push(options.source);
            globalThis.packdownMount(root, options);
        };
        context.mount(f.field);
        await f.mount();
        equal(f.field.editor.querySelector('strong').textContent, 'Hosted');
        f.field.value = 'Updated';
        equal(f.field.editor.textContent, 'Updated');
        equal(calls.join('|'), '**Hosted**|Updated');
    });

    test('a failed WASM mount leaves an editable named source textarea', async context => {
        const f = prototype('**Original**');
        f.field.mountEditor = () => { throw new Error('Unavailable'); };
        context.mount(f.field);
        await f.field.ready;
        equal(Boolean(f.field.active), false);
        equal(f.field.root.hidden, true);
        equal(f.field.fallback.hidden, false);
        equal(f.field.fallback.name, 'markdown');
        equal(f.field.fallback.disabled, false);
        equal(f.field.value, '**Original**');
    });

}

import {init} from './index.js';
import './Editor.js';
import wasm from './PackdownDemo.wasm';

// AppKit menus use the editor's existing commands, independent of which
// controls happen to be visible in its attached toolbar.
function installMenus(editor, bridge) {
    const root = editor.root;
    const button = action => root.querySelector('[data-markdown-action="'+action+'"]');
    const menu = root.querySelector('[data-markdown-menu]');
    const source = () => editor.mode === 'markdown';
    const selection = () => window.getSelection();
    const element = node => node?.nodeType === 1 ? node : node?.parentElement;
    const within = () => {
        const selected = selection();
        return selected?.rangeCount && editor.editor.contains(selected.anchorNode) &&
            editor.editor.contains(selected.focusNode);
    };
    const closest = selector => within() ? element(selection().anchorNode)?.closest(selector) : null;
    const pressed = action => button(action)?.getAttribute('aria-pressed') ?? 'false';
    const escaped = text => {
        const span = document.createElement('span');
        span.textContent = text;
        return span.innerHTML;
    };
    const select = node => {
        editor.editor.focus();
        const range = document.createRange();
        range.selectNode(node);
        selection().removeAllRanges();
        selection().addRange(range);
    };
    const sourceCode = () => {
        const {value,selectionStart,selectionEnd}=editor.sourceEditor;
        const selected=value.slice(selectionStart,selectionEnd);
        const whole=/^(`+)([\s\S]*?)\1$/.exec(selected);
        if(whole && whole[1].length > 0 && !whole[2].includes('\n'))
            return {start:selectionStart,end:selectionEnd,text:whole[2],active:true};
        const before=/`+$/.exec(value.slice(0,selectionStart));
        const after=/^`+/.exec(value.slice(selectionEnd));
        if(before && after && before[0]===after[0] && !selected.includes('\n'))
            return {start:selectionStart-before[0].length,end:selectionEnd+after[0].length,text:selected,active:true};
        const marker='`'.repeat(1+Math.max(0,...Array.from(selected.matchAll(/`+/g),m=>m[0].length)));
        const padding=selected.startsWith('`')||selected.endsWith('`')?' ':'';
        return {start:selectionStart,end:selectionEnd,text:marker+padding+selected+padding+marker,active:false,offset:marker.length+padding.length,selected};
    };
    const sourceFence = () => editor.sourceFence();
    const sourceListType = () => {
        const kinds=editor.sourceLines().lines.map(line=>{
            const marker=editor.sourceListMarker(line);
            return marker?(editor.sourceTask(line,marker)?'task':marker[2]?'ordered':'unordered'):'none';
        });
        return kinds.every(kind=>kind===kinds[0])?kinds[0]:'none';
    };
    function states() {
        const result = {};
        const add = (id, enabled, state='off') => result[id]={enabled:Boolean(enabled),state};
        if (!editor.active) {
            add('markdown',true,'on');
            return result;
        }
        const selected=selection(), rich=!source();
        const editing = !editor.hasAttribute('disabled') && !editor.hasAttribute('readonly') &&
            editor.linkPanel.hidden && (source() || within());
        const pre=rich ? closest('pre') : sourceFence(), inline=rich && closest('code:not(pre code)');
        const table=rich && editor.selectedTableCell();
        const list=source()?sourceListType():editor.lastListValue;
        const lines=source()?editor.sourceLines().lines:[];
        const heading=editor.headingContext();
        const quote=source()?!!editor.sourceQuoteMarker(lines[0]):!!closest('blockquote');
        const formats=editing&&!pre;
        const plainBlock=formats&&!table&&list==='none';
        const toggle = (id, value, allowed=formats) => add(id,allowed,value?'on':'off');
        for (const id of ['bold','italic','strikeThrough']) {
            const state=source()?(editor.sourceFormatEdit(id).active?'on':'off'):
                ({true:'on',mixed:'mixed'}[pressed(id)]||'off');
            add(id,formats,state);
        }
        for (const id of ['link','image']) {
            const available=source()?lines.length===1:within();
            add(id,formats&&available,pressed(id)==='true'?'on':'off');
        }
        toggle('inline-code',source()?sourceCode().active:!!inline,
            formats&&(source()?lines.length===1:!!inline||(!selected.isCollapsed&&!selected.toString().includes('\n'))));
        toggle('paragraph',!heading.level&&!quote&&!pre&&list==='none'&&!table,editing&&heading.available);
        for(let i=1;i<=6;i++)toggle('heading-'+i,heading.level===i,editing&&heading.available);
        toggle('quote',quote,plainBlock);
        add('rule',plainBlock);
        toggle('code-block',!!pre,editing&&!table&&(!!pre||list==='none'));
        for(const kind of ['unordered','ordered','task'])toggle('list-'+kind,list===kind,formats&&!table);
        add('remove-list',formats&&!table&&list!=='none');
        const task=rich&&closest('li')&&editor.taskBox(closest('li'));
        const taskMarker=source()&&editor.sourceTask(lines[0],editor.sourceListMarker(lines[0]));
        toggle('check-task',source()?!!taskMarker&&taskMarker[1].toLowerCase()==='x':!!task?.checked,
            formats&&(source()?lines.length===1&&!!taskMarker:!!task));
        add('indent',formats&&!button('indent').disabled);
        add('outdent',formats&&!button('outdent').disabled);
        add('line-break',editing);
        add('footnote',formats&&source());
        add('table',formats&&!table);
        for(const operation of ['row','column','remove-row','remove-column','header','align-left','align-center','align-right','remove']){
            const control=root.querySelector('[data-table-operation="'+operation+'"]');
            toggle('table-'+operation,control.getAttribute('aria-pressed')==='true',editing&&!!table);
        }
        toggle('rich',rich,true);toggle('markdown',!rich,true);
        toggle('toolbar',!menu.hidden,true);
        return result;
    }
    function replaceLines(transform) {
        const {start,end,lines,selectionStart,selectionEnd}=editor.sourceLines();
        const changed=lines.map(transform);
        const text=changed.join('\n');
        const from=Math.max(start,selectionStart+changed[0].length-lines[0].length);
        editor.replaceSourceLines(start,end,text,from,selectionStart===selectionEnd?from:
            Math.max(from,selectionEnd+text.length-(end-start)));
    }
    function insertSource(text, block=false) {
        const {value,selectionStart:start,selectionEnd:end}=editor.sourceEditor;
        let prefix='',suffix='';
        if(block){
            const before=value.slice(0,start),after=value.slice(end);
            prefix=before&&!before.endsWith('\n\n')?(before.endsWith('\n')?'\n':'\n\n'):'';
            suffix=after&&!after.startsWith('\n\n')?(after.startsWith('\n')?'\n':'\n\n'):'';
        }
        editor.replaceSourceLines(start,end,prefix+text+suffix,start+prefix.length+text.length);
    }
    function applyBlock(command) {
        if(command==='paragraph'||command.startsWith('heading-')){
            editor.applyHeading(command==='paragraph'?0:+command.slice(8));
            return;
        }
        if(source()){
            if(command==='quote'){
                const remove=!!editor.sourceQuoteMarker(editor.sourceLines().lines[0]);
                replaceLines(line=>remove?line.replace(/^ {0,3}>[ \t]?/,''):'> '+line);
            }else if(command==='rule')insertSource('---',true);
            else if(command==='code-block'){
                const existing=sourceFence();
                if(existing){
                    const caret=existing.start+Math.max(0,Math.min(existing.text.length,editor.sourceEditor.selectionStart-existing.bodyStart));
                    editor.replaceSourceLines(existing.start,existing.end,existing.text,caret);
                    return;
                }
                const {start,end,lines}=editor.sourceLines();
                const text=lines.join('\n');
                const fence='`'.repeat(Math.max(3,1+Math.max(0,...Array.from(text.matchAll(/`+/g),m=>m[0].length))));
                const replacement=fence+'\n'+text+'\n'+fence;
                editor.replaceSourceLines(start,end,replacement,start+fence.length+1,start+fence.length+1+text.length);
            }
            return;
        }
        if(command==='quote'){
            document.execCommand(closest('blockquote')?'outdent':'indent',false,'');
            editor.normalizeQuotes();
        }else if(command==='rule')document.execCommand('insertHorizontalRule',false,'');
        else if(command==='code-block'){
            const pre=closest('pre');
            if(pre){
                const text=editor.codeText(pre.querySelector('code')??pre);
                select(pre);
                document.execCommand('insertHTML',false,'<p>'+escaped(text).replace(/\n/g,'<br>')+'</p>');
            }else{
                const block=closest('p,h1,h2,h3,h4,h5,h6');
                const text=selection().isCollapsed?(block?.innerText??''):selection().toString();
                if(selection().isCollapsed&&block)select(block);
                document.execCommand('insertHTML',false,'<pre data-packdown-new-code><code>'+editor.codeMarkup(text)+'</code></pre>');
                editor.focusNewCode();
            }
        }
    }
    function perform(command) {
        const state=states()[command];
        if(!state?.enabled)return false;
        // A native menu can temporarily take keyboard focus. WebKit may
        // otherwise restore an older insertion point when an editing action
        // refocuses the contenteditable host.
        if(!source()&&within()&&!['rich','markdown','toolbar'].includes(command)){
            const saved=selection().getRangeAt(0).cloneRange();
            (closest('pre > code')??editor.editor).focus();
            selection().removeAllRanges();selection().addRange(saved);
        }
        if(command==='rich'||command==='markdown'){
            editor.mode=command;editor.savePreferences({mode:command});
        }else if(command==='toolbar')button('menu').click();
        else if(command.startsWith('table-')){
            const action=command.slice(6);
            if(action.startsWith('align-'))editor.editTable('align',state.state==='on'?'':action.slice(6));
            else editor.editTable(action);
        }else if(command.startsWith('list-')||command==='remove-list'){
            const kind=command==='remove-list'||state.state==='on'?'none':command.slice(5);
            if(source())editor.applySourceList(kind);
            else root.packdownApplyList(root,kind);
        }else if(command==='check-task'){
            if(source())replaceLines(line=>line.replace(/^(\s*(?:[-+*]|\d{1,9}[.)])[ \t]+)\[([ xX\t])\]/,(_,p,c)=>p+(c.toLowerCase()==='x'?'[ ]':'[x]')));
            else editor.taskBox(closest('li'))?.click();
        }else if(command==='footnote'){
            // Footnotes remain source-only. Add a unique reference and its
            // definition in a single native text edit, then focus the definition.
            const {value,selectionEnd:end}=editor.sourceEditor;
            const used=new Set(Array.from(value.matchAll(/\[\^([0-9]+)\]/g),m=>m[1]));
            let number=1;while(used.has(String(number)))number++;
            const reference='[^'+number+']';
            const remainder=reference+value.slice(end);
            const gap=remainder.endsWith('\n\n')?'':remainder.endsWith('\n')?'\n':'\n\n';
            const text=remainder+gap+reference+': ';
            editor.replaceSourceLines(end,value.length,text,end+text.length);
        }else if(command==='inline-code'){
            if(source()){
                const edit=sourceCode(),from=edit.start+(edit.offset??0);
                editor.replaceSourceLines(edit.start,edit.end,edit.text,from,from+(edit.active?edit.text.length:edit.selected.length));
            }else{
                const code=closest('code');
                if(code){
                    const text=code.textContent;select(code);
                    document.execCommand('insertHTML',false,escaped(text));
                }else{
                    const text=selection().toString();
                    const block=closest('p,h1,h2,h3,h4,h5,h6');
                    const hadBreak=block?.lastChild?.nodeName==='BR';
                    document.execCommand('insertHTML',false,'<code data-packdown-menu-code>'+escaped(text)+'</code>');
                    const added=editor.editor.querySelector('[data-packdown-menu-code]');
                    if(added){
                        added.removeAttribute('data-packdown-menu-code');
                        // WebKit adds a placeholder BR when the insertion
                        // replaces the last text in a paragraph. It is not a
                        // Markdown hard break unless one already existed.
                        const next=added.nextSibling;
                        if(!hadBreak&&next?.nodeName==='BR'&&!next.nextSibling){
                            next.remove();
                            editor.editor.dispatchEvent(new Event('input',{bubbles:true}));
                        }
                        const range=document.createRange();range.selectNodeContents(added);
                        selection().removeAllRanges();selection().addRange(range);
                    }
                }
            }
        }else if(command==='paragraph'||command.startsWith('heading-')||['quote','rule','code-block'].includes(command))applyBlock(command);
        else if(command==='line-break'){
            if(source())insertSource(sourceFence()?'\n':'  \n');
            else document.execCommand('insertLineBreak',false,'');
        }else button(command)?.click();
        schedule();
        return true;
    }
    // Selection changes, formatting, and preference changes all use the same
    // state snapshot. Do not send a new message unless it actually changed.
    let previous='',pending=false;
    function publish(){
        pending=false;
        const value=states(),json=JSON.stringify(value);
        if(json!==previous){previous=json;bridge.postMessage({type:'menu-state',value});}
    }
    function schedule(){if(!pending){pending=true;setTimeout(publish,0);}}
    document.addEventListener('selectionchange',schedule);
    for(const name of ['input','click','keyup','select','focusin','focusout'])editor.addEventListener(name,schedule);
    new MutationObserver(schedule).observe(root,{subtree:true,attributes:true,
        attributeFilter:['aria-pressed','hidden','disabled','data-editor-mode','data-active','value']});
    window.packdownMenu={perform,states};
    schedule();
}

(async () => {
    const bridge = window.webkit.messageHandlers.packdown;
    const documentState = await bridge.postMessage({type:'open'});
    let preferences = documentState.preferences;
    const editor = document.createElement('packdown-editor');
    editor.setAttribute('label','Markdown document');
    editor.preferenceStorage = {
        getItem: () => preferences,
        setItem: (_, value) => {
            preferences = value;
            bridge.postMessage({type:'preferences', value});
        }
    };
    editor.value = documentState.source;
    try {
        await init({module:wasm});
        editor.mountEditor = globalThis.packdownMount;
    } catch {
        editor.mountEditor = () => { throw new Error('Editor unavailable'); };
    }
    document.body.append(editor);
    await editor.ready;
    editor.addEventListener('input', () => {
        bridge.postMessage({type:'edit', value:editor.value});
    });
    // Native menus rely on WebKit's ordinary editing and undo actions.
    const content = () => !editor.active ? editor.fallback :
        editor.mode === 'markdown' ? editor.sourceEditor : editor.editor;
    content().focus();
    await bridge.postMessage({type:'ready', rich: Boolean(editor.active)});
    installMenus(editor, bridge);
})().catch(error => {
    document.body.textContent = 'The editor could not be loaded.';
    console.error(error);
});

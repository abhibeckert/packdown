/** Render the supported Packdown dialect as safe HTML. */
let segmenter;
const graphemes = text => /[^\x00-\x7f]/.test(text)
    ? Array.from((segmenter ??= new Intl.Segmenter(undefined, {granularity:'grapheme'})).segment(text), item => item.segment)
    : text.split('');
const whitespace = char => /^\p{White_Space}/u.test(char);
const escapes = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};

function safeURL(value) {
    if (/[\\\x00-\x20\x7f-\x9f\p{White_Space}]/u.test(value)) return false;
    const scheme=/^([^:/?#]*):/.exec(value);
    if(!scheme)return true;
    const rest=value.slice(scheme[0].length);
    return /^(https?)$/i.test(scheme[1]) ? /^\/\/[^/?#]/.test(rest) :
        /^(mailto|tel)$/i.test(scheme[1]) && !!rest;
}
const safeImage = url => !!url&&safeURL(url)&&!/^(mailto|tel):/i.test(url);
const escapeHTML = text => text.replace(/[&<>"']/g,c=>escapes[c]);
const boundary = before => before==null||whitespace(before)||"([{'\"*_~".includes(before);
const httpPrefix = (chars,p) => /^https?:\/\//i.test(chars.slice(p,p+8).join(''));
function inlineLink(chars,start,limit=chars.length) {
    let p=start+1, depth=1, url='', title=null;
    const end=Math.min(limit,start+4097), labelStart=p;
    const valid=()=>p<end&&chars[p]!=='\n';
    const padding=()=>{while(valid()&&[' ','\t'].includes(chars[p]))p++;};
    while(valid()){
        const c=chars[p];
        if(c==='\\'){p+=2;continue;}
        if(c==='['&&++depth>8)return null;
        if(c===']'&&!--depth)break;
        p++;
    }
    if(!valid()||chars[p]!==']')return null;
    const labelEnd=p++;
    if(!valid()||chars[p++]!=='(')return null;
    padding();const angled=chars[p]==='<';if(angled)p++;
    depth=0;
    while(valid()){
        const c=chars[p];
        if(angled&&c==='>')break;
        if(!angled&&!depth&&[')',' ','\t'].includes(c))break;
        if(c==='\\'){
            if(!valid()||++p>=end||!['(',')','<','>','[',']','\\',"'","\"",'|'].includes(chars[p]))return null;
            url+=chars[p++];continue;
        }
        if(!angled&&c==='('&&++depth>32)return null;
        if(!angled&&c===')')depth--;
        if(whitespace(c)||c==='<'||c==='>')return null;
        url+=c;p++;
    }
    if(!valid()||depth)return null;
    if(angled&&chars[p++]!=='>')return null;
    const before=p;padding();
    if(p!==before&&valid()&&['"',"'",'('].includes(chars[p])){
        const close=chars[p]==='('?')':chars[p];p++;title='';
        while(valid()&&chars[p]!==close){
            if(chars[p]==='\\'&&++p>=end)return null;
            title+=chars[p++];
        }
        if(!valid()||chars[p++]!==close)return null;
        padding();
    }
    if(!valid()||chars[p]!==')'||!safeURL(url))return null;
    return {labelStart,labelEnd,finish:p+1,url,title};
}
function automaticLink(chars,start,before,counts){
    const angled=chars[start]==='<',begin=angled?start+1:start;
    if(!(angled||boundary(before))||!httpPrefix(chars,begin))return null;
    let p=begin,paren=0,bracket=0;
    while(p<chars.length&&p-begin<4096){
        const c=chars[p];
        if(whitespace(c)||['<','>','"'].includes(c))break;
        if(!angled){
            if(c==='(')paren++;
            if(c===')'&&paren--===0)break;
            if(c==='[')bracket++;
            if(c===']'&&bracket--===0)break;
        }
        p++;
    }
    if(p-begin===4096&&p<chars.length&&!whitespace(chars[p])&&chars[p]!=='>')return null;
    if(angled&&chars[p]!=='>')return null;
    if(!angled)while(p>begin&&(".,;:!?".includes(chars[p-1])||counts[chars[p-1]]>0))p--;
    const url=chars.slice(begin,p).join('');
    return safeURL(url)?{url,finish:p+(angled?1:0)}:null;
}

const refKey=id=>graphemes(id).reduce((out,c)=>whitespace(c)?out.endsWith(' ')?out:out+' ':out+c,'').trim().toLowerCase();
function bracket(chars,start,limit=chars.length){
    if(chars[start]!=='[')return null;
    let p=start+1,depth=1,nested=false,budget=999;
    while(p<limit&&budget>0&&!/^[\r\n\v\f\u0085\u2028\u2029]+$/.test(chars[p])){
        const c=chars[p];
        if(c==='\\'&&p+1<limit&&chars[p+1]!=='\n'){p+=2;budget-=2;continue;}
        if(c==='['){nested=true;if(++depth>8)return null;}
        if(c===']'&&!--depth)return {start:start+1,end:p,finish:p+1,nested};
        p++;budget--;
    }
    return null;
}
function referenceLink(chars,start,limit=chars.length){
    const first=bracket(chars,start,limit);if(!first||chars[first.finish]==='(')return null;
    const raw=chars.slice(first.start,first.end).join('');let id=raw,suffix='',finish=first.finish;
    const second=bracket(chars,finish,limit);
    if(second&&!second.nested){
        suffix=chars.slice(finish,second.finish).join('');finish=second.finish;
        const key=chars.slice(second.start,second.end).join('');
        if(key)id=key;else if(first.nested)return null;
    }else if(first.nested)return null;
    if(!refKey(id)||id.startsWith('^'))return null;
    return {labelStart:first.start,labelEnd:first.end,finish,id,suffix,raw};
}
function referenceDefinition(line){
    if(!/^ {0,3}\[/.test(line))return null;
    const chars=graphemes(line),start=chars.findIndex(c=>c!==' '),label=bracket(chars,start);
    if(!label||label.nested||chars[label.finish]!==':')return null;
    const id=chars.slice(label.start,label.end).join(''),value=chars.slice(label.finish+1).join('');
    if(!refKey(id)||id.startsWith('^')||!value.trim()||chars.length-label.finish-1>=4096)return null;
    const wrapped=graphemes('[x]('+value+')'),link=inlineLink(wrapped,0);
    return link&&link.finish===wrapped.length?{id,link}:null;
}

function footnoteReference(chars,start,limit=chars.length){
    if(chars[start]!=='['||chars[start+1]!=='^')return null;
    let p=start+2;
    while(p<limit&&chars[p]!==']'){
        if(p-start>129||whitespace(chars[p])||['[','\\'].includes(chars[p]))return null;
        p++;
    }
    return p>start+2&&p<limit?{label:chars.slice(start+2,p).join(''),finish:p+1}:null;
}
function footnoteOpening(line){
    if(!/^ {0,3}\[\^/.test(line))return null;
    const chars=graphemes(line),start=chars.findIndex(c=>c!==' '),ref=footnoteReference(chars,start);
    if(!ref||chars[ref.finish]!==':')return null;
    return {label:ref.label,body:chars.slice(ref.finish+1).join('').replace(/^[ \t]+/,'')};
}
const refID=(number,occurrence)=>'packdown-fnref-'+number+(occurrence===1?'':'-'+occurrence);
function renderFootnoteReference(label,notes,plain){
    if(plain)return '[^'+label+']';
    const key=label.toLowerCase();
    if(notes)notes.hasReferences=true;
    if(!notes?.resolving||!notes.definitions.has(key))return escapeHTML('[^'+label+']');
    if(!notes.references.has(key))notes.references.set(key,{number:notes.references.size+1,count:0});
    const ref=notes.references.get(key),id=refID(ref.number,++ref.count);
    return '<sup id="'+id+'"><a href="#packdown-fn-'+ref.number+'" role="doc-noteref">'+ref.number+'</a></sup>';
}
function finishFootnotes(html,notes){
    if(!notes.references.size)return html;
    html+=(html?'\n':'')+'<section class="footnotes" role="doc-endnotes">\n<ol>\n';
    for(const [key,{number,count}] of notes.references){
        const body=renderDocument(notes.definitions.get(key),{definitions:new Map,linkDefinitions:notes.linkDefinitions,resolving:true}),links=[];
        for(let i=1;i<=count;i++)links.push('<a href="#'+refID(number,i)+'" role="doc-backlink" aria-label="Back to reference '+number+(i===1?'':'.'+i)+'">↩</a>');
        const back=links.join(' ');
        html+='<li id="packdown-fn-'+number+'">\n'+(body.endsWith('</p>')?body.slice(0,-4)+' '+back+'</p>\n':(body?body+'\n':'')+'<p>'+back+'</p>\n')+'</li>\n';
    }
    return html+'</ol>\n</section>';
}

function inlineCode(chars,start,limit) {
    let p=start;
    while(p<limit&&chars[p]==='\x60')p++;
    const count=p-start,content=p,end=Math.min(limit,p+4096);
    while(p<end&&chars[p]!=='\n'){
        if(chars[p]!=='\x60'){p++;continue;}
        const close=p;
        while(p<limit&&chars[p]==='\x60')p++;
        if(p-close===count){
            let text=chars.slice(content,close).join('');
            if(text.startsWith(' ')&&text.endsWith(' ')&&/[^ ]/.test(text))text=text.slice(1,-1);
            return {text,finish:p};
        }
    }
    return null;
}

function highlightLine(line){
    const chars=graphemes(line),n=chars.length;
    const digit=c=>c!=null&&/^[0-9]$/.test(c), word=c=>c!=null&&/^[\p{L}\p{N}_]/u.test(c);
    let p=0,previous,html='';
    while(p<n){
        const start=p,c=chars[p];let kind;
        if(['"',"'","\x60"].includes(c)){
            p++;
            while(p<n){const d=chars[p++];if(d===c)break;if(d==='\\'&&p<n)p++;}
            kind='string';previous=c;
        }else if(digit(c)&&!word(previous)){
            p++;
            if(c==='0'&&/^[xXbBoO]$/.test(chars[p]??'')){
                const prefix=chars[p++].toLowerCase(),begin=p;
                const valid=prefix==='x'?/^[0-9a-fA-F]$/:prefix==='b'?/^[01]$/:/^[0-7]$/;
                while(p<n&&valid.test(chars[p]))p++;
                if(p===begin)p=start+1;
            }else{
                while(digit(chars[p]))p++;
                if(chars[p]==='.'&&digit(chars[p+1])){p++;while(digit(chars[p]))p++;}
                if(chars[p]==='e'||chars[p]==='E'){
                    let q=p+1;if(chars[q]==='+'||chars[q]==='-')q++;
                    if(digit(chars[q])){while(digit(chars[q]))q++;p=q;}
                }
            }
            if(!word(chars[p]))kind='number';
            previous=chars[p-1];
        }else{p++;previous=c;}
        const text=escapeHTML(chars.slice(start,p).join(''));
        html+=kind?'<span class="packdown-code-'+kind+'">'+text+'</span>':text;
    }
    return html;
}
function fenceOpening(line){
    const m=/^( {0,3})(\x60{3,}|~{3,})(.*)$/.exec(line);
    if(!m||m[2][0]==='\x60'&&m[3].includes('\x60'))return null;
    const lang=m[3].trim().split(/\s+/)[0];
    return {marker:m[2][0],count:m[2].length,indent:m[1].length,language:/^[A-Za-z0-9_+-]{1,64}$/.test(lang)?lang:'',lines:[]};
}
function fenceClosing(line,code){
    const m=/^ {0,3}(\x60+|~+)[ \t]*$/.exec(line);
    return m&&m[1][0]===code.marker&&m[1].length>=code.count;
}
function renderCode(code){
    let html='<pre><code'+(code.language?' class="language-'+code.language+'"':'')+'>';
    for(const line of code.lines){
        const [,indent]=indentation(line);
        html+='<span class="packdown-code-line"'+(indent?' style="--packdown-indent:'+indent+'"':'')+'>'+highlightLine(line)+'\n</span>';
    }
    return html+'</code></pre>';
}

function renderBlock(source, level = 0, plain = false, notes) {
    const tag = level ? "h" + level : "p";
    const chars = graphemes(source);
    const n = chars.length;
    let html = plain?'':'<' + tag + '>', buffer = '', i = 0;
    const events = new Map(), pending = [], counts = {};
    let link=null,resolvedReference=false,referenceSuffix='';
    const tags = ['em', 'strong', 'del'];
    const active = [0, 0, 0], nesting = [];
    const letter = c => c != null && /^\p{L}/u.test(c);
    for (let p = 0; p < n;) {
        const char = chars[p];
        if(link&&p===link.labelEnd){
            while(pending.length>link.floor)counts[pending.pop().char]--;
            events.set(p,[link.reference?'referenceEnd':'end',link.finish-p]);p=link.finish;link=null;continue;
        }
        if(char==='\x60'){
            const m=inlineCode(chars,p,link?.labelEnd??n);
            if(m){events.set(p,['code',m.text,m.finish-p]);p=m.finish;continue;}
            p++;while(chars[p]==='\x60')p++;continue;
        }
        if(char==='!'&&chars[p+1]==='['){
            const m=inlineLink(chars,p+1,link?.labelEnd??n);
            if(m){
                if(safeImage(m.url)){
                    const alt=renderBlock(chars.slice(m.labelStart,m.labelEnd).join(''),0,true);
                    events.set(p,['image',m.url,m.title,m.finish-p,alt]);
                }
                p=m.finish;continue;
            }
        }
        if(char==='!'&&chars[p+1]==='['){
            const m=referenceLink(chars,p+1,link?.labelEnd??n);
            if(m){const alt=renderBlock(m.raw,0,true);events.set(p,['referenceImage',m.id,m.suffix,m.finish-p,m.raw,alt]);p=m.finish;continue;}
        }
        if(!link&&char==='['){
            const m=inlineLink(chars,p);
            if(m){
                events.set(p,['link',m.url,m.title,m.labelStart-p]);link={...m,floor:pending.length};p=m.labelStart;continue;
            }
        }
        if(!link&&char==='['){
            const ref=footnoteReference(chars,p);
            if(ref){events.set(p,['footnote',ref.label,ref.finish-p]);p=ref.finish;continue;}
        }
        if(!link&&char==='['){
            const m=referenceLink(chars,p);
            if(m){events.set(p,['reference',m.id,m.suffix,m.labelStart-p]);link={...m,reference:true,floor:pending.length};p=m.labelStart;continue;}
        }
        if(!link&&['<','h','H'].includes(char)){
            const m=automaticLink(chars,p,chars[p-1],counts);
            if(m){events.set(p,['auto',m.url,m.finish-p]);p=m.finish;continue;}
        }
        if (char === '\\') { p += 2; continue; }
        if (!'*_~'.includes(char) || chars[p - 1] === char) { p++; continue; }
        let end = p + 1;
        while (chars[end] === char) end++;
        const length = end - p, before = chars[p - 1], after = chars[end];
        if ((char === '~' ? length !== 2 : length > 3 && !(length <= 6 && counts[char])) || (char === '_' && letter(before) && letter(after))) {
            p = end; continue;
        }
        let used = 0;
        if (before != null && !whitespace(before)) {
            while (used < length && counts[char]) {
                const candidate = pending.findLastIndex(item => item.char === char);
                if(candidate<(link?.floor??0))break;
                const prior = pending[candidate];
                if (after != null && !whitespace(after) && char !== '~' && prior.end - prior.start + length - used === 3) break;
                while (pending.length - 1 > candidate) counts[pending.pop().char]--;
                const opening = pending.pop();
                counts[char]--;
                const amount = char === '~' ? 2 : Math.min(2, opening.end - opening.start, length - used);
                const style = char === '~' ? 2 : amount - 1;
                events.set(opening.end - amount, [style, 1, amount]);
                events.set(p + used, [style, -1, amount]);
                opening.end -= amount;
                used += amount;
                if (opening.end > opening.start) { pending.push(opening); counts[char]++; }
            }
        }
        if (used < length && length - used <= 3 && after != null && !whitespace(after)) {
            pending.push({char, start:p + used, end});
            counts[char] = (counts[char] || 0) + 1;
        }
        p = end;
    }
    const syncStyles = () => {
        if(plain)return;
        const missing = nesting.findIndex(style => !active[style]);
        if (missing !== -1) while (nesting.length > missing) html += '</' + tags[nesting.pop()] + '>';
        for (let style = 0; style < 3; style++) {
            if (active[style] && !nesting.includes(style)) { nesting.push(style); html += '<' + tags[style] + '>'; }
        }
        };
    const flush = () => {if(!buffer)return;syncStyles();html+=buffer;buffer='';};

    while (i < n) {
        const char = chars[i], next = chars[i + 1];
        if (char === '\\' && i + 1 < n) {
            if (next === '\n') {
                buffer += plain?' ':'<br>'; flush(); i += 2; continue;
            }
            if ('*_~\\#-=+.()[]><:!\x60|'.includes(next)) {
                buffer += plain?next:(escapes[next] ?? next); i += 2; continue;
            }
        }
        if (events.has(i)) {
            flush();
            const [style, delta, length, extra, alt, imageAlt] = events.get(i);
            if(style==='reference'){
                if(notes)notes.hasLinkReferences=true;
                const def=notes?.resolving?notes.linkDefinitions?.get(refKey(delta)):null;
                resolvedReference=!!def;referenceSuffix=length;
                if(!plain){
                    if(def){while(nesting.length)html+='</'+tags[nesting.pop()]+'>';html+='<a href="'+escapeHTML(def.url)+'"'+(def.title!=null?' title="'+escapeHTML(def.title)+'"':'')+'>';}
                    else {syncStyles();html+='[';}
                }
                i+=extra;
            }else if(style==='referenceEnd'){
                if(!plain){if(resolvedReference){while(nesting.length)html+='</'+tags[nesting.pop()]+'>';html+='</a>';}else{syncStyles();html+=escapeHTML(']'+referenceSuffix);}}
                resolvedReference=false;referenceSuffix='';i+=delta;
            }else if(style==='referenceImage'){
                if(notes)notes.hasLinkReferences=true;
                const def=notes?.resolving?notes.linkDefinitions?.get(refKey(delta)):null;
                syncStyles();html+=plain?imageAlt:def&&safeImage(def.url)?'<img src="'+escapeHTML(def.url)+'" alt="'+escapeHTML(imageAlt)+'"'+(def.title!=null?' title="'+escapeHTML(def.title)+'"':'')+'>':escapeHTML('!['+alt+']'+length);i+=extra;
            }else if(style==='footnote'){syncStyles();html+=renderFootnoteReference(delta,notes,plain);i+=length;}else if(style==='code'){syncStyles();html+=plain?delta:'<code>'+escapeHTML(delta)+'</code>';i+=length;}else if(style==='image'){
                syncStyles();html+=plain?alt:'<img src="'+escapeHTML(delta)+'" alt="'+escapeHTML(alt)+'"'+(length!=null?' title="'+escapeHTML(length)+'"':'')+'>';i+=extra;
            }else if(typeof style==='string'){
                while(nesting.length)html+='</'+tags[nesting.pop()]+'>';
                if(style==='end'){if(!plain)html+='</a>';i+=delta;}
                else if(style==='link'){if(!plain)html+='<a href="'+escapeHTML(delta)+'"'+(length!=null?' title="'+escapeHTML(length)+'"':'')+'>';i+=extra;}
                else {if(!plain)html+='<a href="'+escapeHTML(delta)+'">';buffer+=plain?delta:escapeHTML(delta);flush();while(nesting.length)html+='</'+tags[nesting.pop()]+'>';if(!plain)html+='</a>';i+=length;}
            }else{active[style]+=delta;i+=length;}
            continue;
        }
        if (char === '\n') {
            const hard = buffer.endsWith('  ');
            if (hard) buffer = buffer.replace(/ +$/, '');
            buffer += hard&&!plain ? '<br>' : ' '; flush();
        } else {
            buffer += plain?char:(escapes[char] ?? char);
        }
        i++;
    }
    flush();
    while (nesting.length) html += '</' + tags[nesting.pop()] + '>';
    return plain?html:html + '</' + tag + '>';
}

// A leading pipe distinguishes a table from prose without lookahead over
// unrelated paragraphs. Only unescaped pipes outside code split cells.
function tableRow(line){
    if(!/^ {0,3}\|/.test(line))return null;
    const chars=graphemes(line),start=chars.findIndex(c=>c!==' ');
    if(chars[start]!=='|')return null;
    const cells=[];let cell=start+1,p=cell,last=cell;
    const trim=(a,b)=>{while(a<b&&[' ','\t'].includes(chars[a]))a++;while(b>a&&[' ','\t'].includes(chars[b-1]))b--;return chars.slice(a,b).join('');};
    while(p<chars.length){
        const c=chars[p];
        if(c==='\\'&&p+1<chars.length){p+=2;last=p;continue;}
        if(c==='\x60'){
            const code=inlineCode(chars,p,chars.length);
            if(code){p=code.finish;last=p;continue;}
            do{p++;}while(chars[p]==='\x60');last=p;continue;
        }
        if(c==='|'){cells.push(trim(cell,p));cell=p+1;}
        else if(c!==' '&&c!=='\t')last=p+1;
        p++;
    }
    if(!cells.length)return null;
    if(last>cell)cells.push(trim(cell,p));
    return cells;
}
function tableSeparator(cells){
    if(!cells||!cells.every(c=>/^:?-{3,}:?$/.test(c)))return null;
    return cells.map(c=>c.startsWith(':')?c.endsWith(':')?'center':'left':c.endsWith(':')?'right':'');
}
function renderTable(rows,header,alignments,notes){
    let html='<table>\n';
    rows.forEach((row,i)=>{
        if(i===0)html+=header?'<thead>\n':'<tbody>\n';
        else if(i===1&&header)html+='</thead>\n<tbody>\n';
        const tag=header&&i===0?'th':'td';
        html+='<tr>\n';
        for(let j=0;j<Math.max(row.length,alignments.length);j++){
            const align=alignments[j];
            html+='<'+tag+(align?' style="text-align:'+align+'"':'')+'>'+renderBlock(row[j]??'',0,false,notes).slice(3,-4)+'</'+tag+'>\n';
        }
        html+='</tr>\n';
    });
    return html+(header&&rows.length===1?'</thead>\n':'</tbody>\n')+'</table>';
}

// Columns, not UTF-16 offsets, determine list nesting.
function indentation(line, column = 0, target = Infinity) {
    let i = 0;
    while (column < target && (line[i] === ' ' || line[i] === '\t')) {
        column += line[i++] === '\t' ? 4 - column % 4 : 1;
    }
    return [i, column];
}
function markerAt(line, column = 0) {
    const [i, indent] = indentation(line,column);
    const m = /^(?:([0-9]{1,9})([.)])|([-+*]))(?=[ \t]|$)/.exec(line.slice(i));
    if (!m) return null;
    const marker = m[2] || m[3], ordered = m[1] != null, start = ordered ? +m[1] : 1;
    const rest = line.slice(i+m[0].length), markerEnd = indent + m[0].length;
    const [padding, paddingEnd] = indentation(rest,markerEnd);
    const empty = padding === rest.length, excess = paddingEnd - markerEnd > 4;
    return {marker,ordered,start,indent,empty,contentIndent:empty||excess?markerEnd+1:paddingEnd,
        content:rest.slice(excess&&!empty?1:padding)};
}
const atx = line => /^ {0,3}(#{1,6})(?:[ \t]+|$)([\s\S]*)$/.exec(line);
const setext = line => /^ {0,3}(=+|-+)[ \t]*$/.exec(line);
const quote = line => {
    const m=/^ {0,3}>[ \t]?/.exec(line);
    if(!m||!/[\x80-\uffff]/.test(line.slice(0,m[0].length+2)))return m;
    const chars=graphemes(line),i=m[0].indexOf('>');
    if(chars[i]!=='>'||chars.slice(0,i).some(c=>c!==' '))return null;
    return [chars.slice(0,i+1+([' ','\t'].includes(chars[i+1])?1:0)).join('')];
};
const rule = line => /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(line);
const nonblank = line => /[^ \t]/.test(line);

function renderDocument(source,notes) {
    const output = [], lists = [];
    let lines = [], blank = false, taskParagraph = false, code=null;
    const top = () => lists.at(-1);
    const append = (html,paragraph=false) => (top()?.item ?? output).push([html,paragraph]);
    const flush = (level = 0) => {
        if (lines.length) {
            const text = lines.join('\n');
            append(renderBlock(level ? text.replace(/^[ \t]+|[ \t]+$/g, '') : text, level,false,notes),!level);
            lines = [];
        }
    };
    const endItem = () => { const frame=top(); frame.items.push([frame.item,frame.checked]); frame.item=[]; frame.checked=null; };
    const closeContainer = () => {
        if(top().quote){
            const frame=lists.pop(),body=frame.item.map(([html])=>html).join('\n');
            append('<blockquote>\n'+(body?body+'\n':'')+'</blockquote>');return;
        }
        endItem();
        const {ordered,start,loose,items} = lists.pop(), tag=ordered?'ol':'ul';
        let html='<'+tag+(ordered&&start!==1?' start="'+start+'"':'')+'>\n';
        for (const [item,checked] of items) {
            if(checked!=null){
                const box='<input type="checkbox" disabled'+(checked?' checked':'')+'>';
                if(item[0]?.[1])item[0][0]='<p>'+box+' '+item[0][0].slice(3);
                else item.unshift(['<p>'+box+'</p>',true]);
            }
            html+='<li>';
            if(item.length) {
                if(loose||!item[0][1])html+='\n';
                html+=item.map(([text,p])=>p&&!loose?text.slice(3,-4):text).join('\n');
                if(loose||!item.at(-1)[1])html+='\n';
            }
            html+='</li>\n';
        }
        append(html+'</'+tag+'>');
    };
    const beginList = (m,base) => lists.push({...m,base,loose:false,items:[],item:[]});
    const match = raw => {
        let line=raw,column=0,matched=0;
        for(const frame of lists){
            if(frame.quote){
                const q=quote(line);if(!q)break;
                line=line.slice(q[0].length);column=0;
            }else{
                const [i,width]=indentation(line,column,frame.contentIndent);
                if(width<frame.contentIndent)break;
                line=line.slice(i);column=width;
            }
            matched++;
        }
        return [line,column,matched];
    };
    const closeMissingQuote = matched => {
        const i=lists.findIndex((frame,i)=>i>=matched&&frame.quote);
        if(i>=0)while(lists.length>i)closeContainer();
    };
    const startBlock = raw => {
        let [line,column,matched]=match(raw),openedItem=false;
        if(!nonblank(line)){closeMissingQuote(matched);blank=true;return [line,true];}
        if(matched<lists.length){
            const f=lists[matched],m=markerAt(line,column);
            if(!f.quote&&m&&!rule(line)&&m.indent<f.contentIndent&&m.indent>=f.base&&m.indent<=f.base+3&&m.marker===f.marker&&m.ordered===f.ordered){
                while(lists.length>matched+1)closeContainer();
                if(blank)f.loose=true;
                endItem();f.contentIndent=m.contentIndent;
                line=m.content;column=m.contentIndent;openedItem=true;blank=false;
            }else while(lists.length>matched)closeContainer();
        }
        if(blank&&top()&&!top().quote)top().loose=true;
        blank=false;
        for(;;){
            if(!nonblank(line))return [line,true];
            const task=openedItem&&/^\[([ xX\t])\](?:[ \t]+|$)/.exec(line);
            if(task){top().checked=/[xX]/.test(task[1]);line=line.slice(task[0].length);taskParagraph=true;return [line,!nonblank(line)];}
            const q=quote(line);
            if(q){lists.push({quote:true,item:[]});line=line.slice(q[0].length);column=0;openedItem=false;continue;}
            const m=markerAt(line,column);
            if(m&&!rule(line)&&m.indent<=column+3){beginList(m,column);line=m.content;column=m.contentIndent;openedItem=true;continue;}
            return [line,false];
        }
    };
    const physical=source.split(/\r\n|\r|\n/);
    if(physical.at(-1)==='')physical.pop();
    for (let index=0;index<physical.length;index++) {
        const raw=physical[index];
        if(code){
            const [line,,matched]=match(raw);
            if(matched<lists.length&&(nonblank(line)||lists.slice(matched).some(f=>f.quote))){
                append(renderCode(code));code=null;
            }else{
                if(fenceClosing(line,code)){append(renderCode(code));code=null;}
                else {let i=0;while(i<code.indent&&line[i]===' ')i++;code.lines.push(line.slice(i));}
                continue;
            }
        }
        if (!nonblank(raw)) {flush();closeMissingQuote(0);blank=!!top();continue;}
        if(lines.length){
            const [adjusted,column,matched]=match(raw);
            const underline=matched===lists.length?setext(adjusted):null;
            if(underline&&!taskParagraph){flush(underline[1][0]==='='?1:2);continue;}
            const m=markerAt(adjusted,column);
            const interrupts=m&&m.indent<=column+3&&(lists.some(f=>!f.quote)||(!m.empty&&(!m.ordered||m.start===1)));
            if(nonblank(adjusted)&&!underline&&!atx(adjusted)&&!quote(adjusted)&&!rule(adjusted)&&!fenceOpening(adjusted)&&!tableRow(adjusted)&&!(lists.length===0&&footnoteOpening(adjusted))&&!interrupts){lines.push(adjusted);continue;}
            flush();
        }
        taskParagraph=false;
        const [line,empty]=startBlock(raw);
        if(empty)continue;
        const definition=lists.length===0&&footnoteOpening(line);
        if(definition){
            let body=definition.body,blanks=0;
            for(let j=index+1;j<physical.length;j++){
                const [indent,columns]=indentation(physical[j],0,4);
                if(columns<4){if(!nonblank(physical[j])){blanks++;continue;}break;}
                body+='\n'.repeat(blanks+1)+physical[j].slice(indent);blanks=0;index=j;
            }
            const key=definition.label.toLowerCase();if(!notes.definitions.has(key))notes.definitions.set(key,body);
            continue;
        }
        const reference=lists.length===0&&referenceDefinition(line);
        if(reference){const key=refKey(reference.id);if(!notes.linkDefinitions.has(key))notes.linkDefinitions.set(key,reference.link);continue;}
        if(!taskParagraph&&(code=fenceOpening(line)))continue;
        if(!taskParagraph&&rule(line)){append('<hr>');continue;}
        const heading=taskParagraph?null:atx(line);
        const row=taskParagraph||heading?null:tableRow(line);
        if(row){
            const next=()=>{
                if(index+1>=physical.length)return null;
                const [line,,matched]=match(physical[index+1]);
                return matched===lists.length?tableRow(line):null;
            };
            let rows=[row],header=false,alignments=row.map(()=>''),second=next();
            const leading=tableSeparator(row),following=tableSeparator(second);
            if(leading&&second&&leading.length===second.length){alignments=leading;rows=[];}
            else if(following&&following.length===row.length){header=true;alignments=following;index++;second=next();}
            while(second){rows.push(second);index++;second=next();}
            append(renderTable(rows,header,alignments,notes));continue;
        }
        if(heading)append(renderBlock(heading[2].replace(/(?:^|[ \t]+)#+[ \t]*$/, '').replace(/[ \t]+$/, ''),heading[1].length,false,notes));
        else lines.push(line);
    }
    if(code)append(renderCode(code));
    flush();
    while(top())closeContainer();
    return output.map(([html])=>html).join('\n');
}

export function renderMarkdown(source) {
    if(typeof source!=='string')throw new TypeError('Markdown must be a string.');
    const notes={definitions:new Map,linkDefinitions:new Map};
    const first=renderDocument(source,notes);
    if(!(notes.hasReferences&&notes.definitions.size)&&!(notes.hasLinkReferences&&notes.linkDefinitions.size))return first;
    notes.resolving=true;notes.references=new Map;
    return finishFootnotes(renderDocument(source,notes),notes);
}

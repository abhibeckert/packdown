// Explicit benchmark of the deployable renderer; not a correctness test.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';

const bundle=resolve(process.env.PACKDOWN_JS_BUNDLE??'.build/packdown-js/packdown.mjs');
const {renderMarkdown}=await import(pathToFileURL(bundle));
const unit='A **bold** line with Unicode 👩🏽‍💻 and & text.  \nNext line.\n\nAnother normal paragraph with **emphasis**.';
const repeated=count=>Array(count).fill(unit).join('\n\n');
const mixed=Array.from({length:100},(_,i)=>`## Sample ${i}\n\n**Bold**, *italic*, ~~removed~~, [inline](/page), [reference][r${i}] and a footnote[^n${i}].\n\n> Quoted **text**.\n\n- [x] Checked\n  - Nested\n- Remaining\n\n| Name | Value |\n| --- | ---: |\n| A | 42 |\n\n\`\`\`swift\n    let value = 42\n    let message = "Hello"\n\`\`\`\n\n[r${i}]: /reference "Title"\n\n[^n${i}]: A **formatted** note.`).join('\n\n');
const cases=[['small',repeated(8),200],['typical',repeated(100),100],['large',repeated(1000),40],['mixed',mixed,60]];
let checksum=0;
console.log(`Node ${process.version}; ${process.platform} ${process.arch}; ${bundle}`);
console.log('Fixture\tUTF8 bytes\tIterations\tMedian ms\tP95 ms');
for(const [name,source,iterations] of cases){
    for(let i=0;i<12;i++)checksum+=Buffer.byteLength(renderMarkdown(source));
    const times=[];
    for(let i=0;i<iterations;i++){
        const start=performance.now(),html=renderMarkdown(source);
        times.push(performance.now()-start);
        checksum+=Buffer.byteLength(html);
    }
    times.sort((a,b)=>a-b);
    const percentile=q=>times[Math.max(0,Math.ceil(q*times.length)-1)].toFixed(3);
    console.log([name,Buffer.byteLength(source),iterations,percentile(.5),percentile(.95)].join('\t'));
}
console.log(`Checksum: ${checksum}`);
console.log(`Peak process RSS: ${process.resourceUsage().maxRSS * 1024} bytes`);

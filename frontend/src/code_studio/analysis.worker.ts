// Bounded line-oriented DSP language. User input is always data.
self.onmessage = ({data}: MessageEvent<{script:string,samples:number[]}>) => {
 try {
  let values = data.samples;
  const lines = data.script.split('\n');
  if (values.length < 1 || values.length > 4096 || lines.length > 128) throw Error('Use 1–4096 samples and at most 128 lines.');
  for (const [i, line] of lines.entries()) {
   const text = line.split('#')[0].trim();
   if (!text) continue;
   const [op, arg, ...rest] = text.split(/\s+/);
   const numeric = op === 'gain' || op === 'offset';
   if (rest.length || numeric !== (arg !== undefined) || (numeric && !Number.isFinite(Number(arg)))) throw Error(`Line ${i+1}: invalid arguments`);
   switch (op) {
    case 'gain': values = values.map(x => x * Number(arg)); break;
    case 'offset': values = values.map(x => x + Number(arg)); break;
    case 'rectify': values = values.map(Math.abs); break;
    case 'mean': values = [values.reduce((a,b) => a+b,0)/values.length]; break;
    case 'rms': values = [Math.hypot(...values)/Math.sqrt(values.length)]; break;
    default: throw Error(`Line ${i+1}: unknown operation ${op}`);
   }
   if (!values.every(Number.isFinite)) throw Error(`Line ${i+1}: numeric overflow`);
  }
  self.postMessage({values});
 } catch (error) { self.postMessage({error:String(error)}); }
};

import {useEffect,useRef} from 'react';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution';
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution';
import 'monaco-editor/esm/vs/basic-languages/yaml/yaml.contribution';
import Worker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
(self as any).MonacoEnvironment={getWorker:()=>new Worker()};
export default function Draft({initial,language,change}:{initial:string,language:string,change:(s:string)=>void}){
 const host=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const editor=monaco.editor.create(host.current!,{value:initial,language,theme:'vs-dark',automaticLayout:true,minimap:{enabled:false},fontSize:12,scrollBeyondLastLine:false});
  const sub=editor.onDidChangeModelContent(()=>change(editor.getValue()));
  return()=>{sub.dispose();const model=editor.getModel();editor.dispose();model?.dispose()}
 },[language]);
 return <div aria-label="Editable source" style={{height:340}} ref={host}/>
}

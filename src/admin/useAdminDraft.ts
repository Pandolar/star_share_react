import { useEffect, useRef, useState } from 'react';
/** Detects form edits and warns before browser unload; use with URL-backed filters. */
export function useUnsavedGuard(snapshot: string, enabled=true) {
  const initial = useRef(snapshot); const [dirty,setDirty]=useState(false); const dirtyRef=useRef(false); dirtyRef.current=dirty;
  useEffect(()=>{ const changed=enabled && snapshot!==initial.current; setDirty(changed); }, [snapshot,enabled]);
  useEffect(()=>{ if(!enabled)return; const handler=(e:BeforeUnloadEvent)=>{ if(!dirtyRef.current)return; e.preventDefault(); e.returnValue=''; }; window.addEventListener('beforeunload',handler); return ()=>window.removeEventListener('beforeunload',handler); },[enabled]);
  return { dirty, reset:(next?:string)=>{ initial.current=next ?? snapshot; setDirty(false); } };
}
export function useDebouncedValue<T>(value:T, delay=300){ const [out,setOut]=useState(value); useEffect(()=>{const t=setTimeout(()=>setOut(value),delay);return()=>clearTimeout(t);},[value,delay]); return out; }

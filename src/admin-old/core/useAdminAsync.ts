import { useEffect, useRef, useState } from 'react';
/** Tiny cancellable loader keyed by explicit query signature; never polls itself. */
export function useAdminAsync<T>(key: string, loader: () => Promise<T>, enabled = true) {
  const [data,setData]=useState<T|null>(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(false);
  const [tick,setTick]=useState(0);
  const loaderRef=useRef(loader); loaderRef.current=loader;
  useEffect(()=>{
    if(!enabled){ setData(null); setError(''); setLoading(false); return; }
    let active=true; setLoading(true); setError('');
    void loaderRef.current().then(v=>{if(active)setData(v);}).catch((e:unknown)=>{if(active)setError(e instanceof Error?e.message:'加载失败');}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[key,tick,enabled]);
  return {data,loading,error,reload:()=>setTick(v=>v+1)};
}

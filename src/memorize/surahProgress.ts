import {statusOf, refKey, type RecallSnapshot} from './recall';
import type {Quran} from '../lib/quran';
// Oldest first: an assessed word replaces its earlier result; silence supplies no evidence.
export function surahProgress(quran:Quran,surah:number,checks:RecallSnapshot[]) {
  const total=quran.rows.filter(r=>r.surah===surah).reduce((sum,r)=>sum+r.wordRanges.length,0);
  const known=new Set<string>(); let assessed=false;
  for(const check of checks){
    if(check.passage.surah!==surah || !check.auditComplete || check.interrupted || check.diagnostics?.error) continue;
    for(const w of check.words){
      const status=statusOf(w,check.issues);
      if(status==='unaided'){known.add(refKey(w));assessed=true;}
      else if(status==='mistake'||status==='corrected'||(status==='hint' && w.verification==='supported')){known.delete(refKey(w));assessed=true;}
    }
  }
  return {verified:known.size,total,percent:assessed && total ? Math.floor(100*known.size/total):null};
}

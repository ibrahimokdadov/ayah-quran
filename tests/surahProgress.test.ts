import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {indexQuran} from '../src/lib/quran';
import {RecallTracker} from '../src/memorize/recall';
import {surahProgress} from '../src/memorize/surahProgress';
it('combines overlapping ranges without double credit and distinguishes silence from a verified hint',()=>{
 const q=indexQuran(JSON.parse(readFileSync('public/quran.json','utf8')));
 const check=(ayah:number)=>{const t=new RecallTracker(q,{surah:112,fromAyah:ayah,toAyah:ayah}); t.applyAudit({words:t.snapshot.words.map(w=>({...w,status:'supported',observed:'fixture',confidence:1}))}); return t.copy();};
 const a=check(1), b=check(2); expect(surahProgress(q,112,[a,a,b])).toEqual({verified:6,total:15,percent:40});
 const silent=structuredClone(a);silent.words.forEach(w=>w.verification='uncertain');expect(surahProgress(q,112,[silent]).percent).toBeNull();expect(surahProgress(q,112,[a,silent]).verified).toBe(4);
 const hinted=structuredClone(a);hinted.words[0].hinted=true;expect(surahProgress(q,112,[a,b,hinted]).verified).toBe(5);
});

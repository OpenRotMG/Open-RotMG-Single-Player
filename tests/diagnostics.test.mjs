import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp} from 'node:fs/promises';import {tmpdir,homedir} from 'node:os';import {join} from 'node:path';
import {explain,LaunchError,Journal,redact,report} from '../dist/diagnostics.js';
import {Runtime} from '../dist/runtime.js';
test('known launch refusals name the cause and a next step; unknown ones point to Discord with the real message',()=>{
 const blocked=explain(new LaunchError('openrotmg.exe',{code:'UNKNOWN'},{code:4551,message:'An Application Control policy has blocked this file.'}),'runtime:start');
 assert.equal(blocked.title,"Couldn't start the game");assert.match(blocked.said,/Application Control policy.*code 4551/);assert.match(blocked.next,/Smart App Control/);
 const odd=explain(new LaunchError('openrotmg.exe',{code:'UNKNOWN'},{code:87,message:'The parameter is incorrect.'}),'runtime:start');
 assert.match(odd.said,/"The parameter is incorrect\." \(code 87\)/);assert.match(odd.next,/Discord/);
 assert.match(explain(Object.assign(new Error('write failed'),{code:'ENOSPC'}),'save:backup').next,/disk is full/);
 assert.equal(explain(new Error('Server exited without verified shutdown: code=101'),'playing').title,'The game server stopped');
});
test('the journal survives rotation and reports redact home folders and emails',async()=>{
 const j=new Journal(await mkdtemp(join(tmpdir(),'journal-')));j.write('first',{path:join(homedir(),'x')});j.write('second');assert.equal(j.recent(5).length,2);
 const text=report({folder:join(homedir(),'game')},undefined,j,['login player@example.com']);assert(!text.includes(homedir()));assert.match(text,/<email>/);assert.match(text,/"event":"second"/);
 assert.equal(redact('a@b.co'),'<email>');
});
test('Copy report retains the largest server update send gap after both log tails roll over',()=>{
 const runtime=new Runtime('resources','user');
 const copy=()=>report({},undefined,{recent:()=>[]},runtime.view().logs,runtime.peakUpdateStall);
 const normal=JSON.stringify({timestamp:'2026-12-25T10:00:02.000Z',target:'lag',level:'INFO',fields:{message:'world tick summary',summary:JSON.stringify({step_hz:20,step_wall:{max_us:16000}})}});
 runtime.serverLine(normal);
 assert.doesNotMatch(copy(),/Largest server update send gap/);
 const stall=(timestamp,gap_ms)=>runtime.serverLine(JSON.stringify({timestamp,target:'lag',level:'WARN',fields:{message:'player update stall',player:987654,world:5,gap_ms}}));
 stall('2026-12-25T09:59:59.000Z',280);
 stall('2026-12-25T10:00:00.000000Z',875.5);
 assert.match(copy(),/player update stall .*gap_ms=875\.5/);
 stall('2026-12-25T10:00:01.000Z',310);
 stall('2026-12-25T10:00:01.500Z','9999');
 for(let i=0;i<301;i++)runtime.serverLine(normal);
 const text=copy();
 assert.doesNotMatch(text,/player update stall|987654/);
 assert.match(text,/Largest server update send gap \(latest server run, any player\): 875\.5 ms at 2026-12-25T10:00:00\.000Z/);
});

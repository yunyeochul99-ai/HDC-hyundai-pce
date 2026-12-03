import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateFftIso} from '../src/fft-iso.ts';

// Synthetic boundaries for testing getters only; no value is proposed for a real asset.
const evidence={standard:'ISO 20816-3:2026',clause:'fixture table',equipmentId:'synthetic',machineGroup:'fixture',ratedPowerKw:100,support:'fixture',rpm:1000,load:'fixture',point:'fixture',direction:'fixture',source:'synthetic fixture',reviewedBy:'fixture reviewer',reviewedOn:'2026-12-03',metric:'broadband-velocity-rms',unit:'mm/s RMS',value:2,bandHz:[10,100],requiredBandHz:[10,100],limits:[2,5,8],equality:'lower-zone'};
test('current archive without ISO evidence and invalid inputs remain ungraded',()=>{
 for(const x of [undefined,{...evidence,unit:'mg'},{...evidence,value:NaN},{...evidence,bandHz:[10,20]},{...evidence,standard:'ISO 20816-1:2026'},{...evidence,reviewedBy:''},{...evidence,limits:[2,2,8]}])assert.equal(evaluateFftIso(x).ok,false);
});
test('uses the recorded boundaries and explicit equality rule',()=>{
 for(const [value,zone] of [[0,'A'],[2,'A'],[2.01,'B'],[5.01,'C'],[8.01,'D']])assert.equal(evaluateFftIso({...evidence,value}).zone,zone);
 assert.equal(evaluateFftIso({...evidence,equality:'upper-zone'}).zone,'B');
});

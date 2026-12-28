import assert from 'node:assert/strict';
import { parseEia, parseStatcan } from './gas-averages.mjs';

const eia = `<table><tr><td class="B6">2026-Nov</td><td>11/02</td><td>4.300</td><td>11/09</td><td>4.250</td>
<td>11/16</td><td>4.200</td><td>11/23</td><td>4.150</td><td>11/30</td><td>4.120</td></tr>
<tr><td>2026-Dec</td><td>12/07</td><td>4.100</td><td>12/14</td><td>4.080</td><td>12/21</td><td>4.060</td><td>12/28</td><td></td></tr></table>`;
assert.deepEqual(parseEia(eia), { date: '2026-12-21', price: 4.06 });
// A December week that ends in January.
assert.deepEqual(parseEia('<td>2026-Dec</td><td>12/28</td><td>4.0</td><td>01/04</td><td>3.95</td>'), { date: '2027-01-04', price: 3.95 });
assert.equal(parseEia('nothing here'), null);

const csv = `"REF_DATE","GEO","DGUID","Type of fuel","UOM","UOM_ID","SCALAR_FACTOR","SCALAR_ID","VECTOR","COORDINATE","VALUE","STATUS","SYMBOL","TERMINATED","DECIMALS"
"2026-10","Vancouver, British Columbia","2016S0503933","Regular unleaded gasoline at self service filling stations","Cents per litre","167","units","0","v1","1.1","185.2","","","","1"
"2026-11","Vancouver, British Columbia","2016S0503933","Regular unleaded gasoline at self service filling stations","Cents per litre","167","units","0","v1","1.1","178.9","","","","1"
"2026-11","Vancouver, British Columbia","2016S0503933","Premium unleaded gasoline at self service filling stations","Cents per litre","167","units","0","v2","1.2","205.0","","","","1"
"2026-11","Victoria, British Columbia","x","Regular unleaded gasoline at self service filling stations","Cents per litre","167","units","0","v3","2.1","170.0","","","","1"
"2026-12","Vancouver, British Columbia","2016S0503933","Regular unleaded gasoline at self service filling stations","Cents per litre","167","units","0","v1","1.1","","..","","","1"`;
assert.deepEqual(parseStatcan(csv), { date: '2026-11', price: 1.789 });
assert.equal(parseStatcan('a,b\n1,2'), null);
console.log('gas averages tests pass');

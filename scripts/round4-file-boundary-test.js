const assert = require('node:assert/strict');

module.exports = async function fileBoundaries(run) {
  for (const linked of [false, true]) {
    for (const over of [false, true]) {
      const result = await run(`(async()=>{
        state.activeKind='equipment';state.externalUpdates.equipment=false;
        const before=JSON.stringify(currentDocument('equipment')), disk=JSON.stringify(await storageGet(STORAGE_KEYS.equipment));
        const handleBefore=state.fileHandles.equipment, pickerBefore=window.showOpenFilePicker, confirmBefore=window.confirm; window.confirm=()=>false;
        const json=JSON.stringify({schemaVersion:2,equipment:[{id:'boundary-${linked}',name:'Boundary ${linked}',slots:['HandR']}]});
        const file=new File([json,' '.repeat(10*1024*1024+${over ? 1 : 0}-json.length)],'boundary.json');
        const read=file.arrayBuffer.bind(file);let reads=0;
        file.arrayBuffer=()=>{reads++;return read();};
        try {
          let reports=[];
          if(${linked}) {window.showOpenFilePicker=async()=>[{getFile:async()=>file}];await openJsonFile();}
          else reports=await importDataFiles([file],{kind:'equipment',mode:'append'});
          return {size:file.size,reads,unchanged:JSON.stringify(currentDocument('equipment'))===before && JSON.stringify(await storageGet(STORAGE_KEYS.equipment))===disk && state.fileHandles.equipment===handleBefore,
            accepted:state.equipment.some(item=>item.id==='boundary-${linked}'),error:reports[0]?.error||''};
        } finally {window.showOpenFilePicker=pickerBefore;window.confirm=confirmBefore;}
      })()`);
      assert.equal(result.size, 10 * 1024 * 1024 + Number(over));
      if (over) {
        assert.equal(result.reads, 0, '10MB+1 must be rejected before decoding / linked=' + linked);
        assert.equal(result.unchanged, true, 'oversized file preserves DB and linked handle');
        if (!linked) assert.match(result.error, /中止/);
      } else {
        assert.equal(result.reads, 1, '10MB file reaches decoder / linked=' + linked);
        assert.equal(result.accepted, true, '10MB valid JSON imports / linked=' + linked);
        assert.equal(result.error, '');
      }
    }
  }
  await run("state.activeTab='manage'; renderCurrentTab()");
  console.log('MV3 round4: real File 10MB and 10MB+1 boundaries passed (linked picker double)');
};

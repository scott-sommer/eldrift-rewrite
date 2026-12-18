const assert = require('node:assert/strict');

function verifyMissionPlan(memory,evidence) {
  const run = memory.missionPlanRun;
  evidence.missionPlan = run;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.missionPlanReload);
  assert.deepEqual(run.results,['saved','existing','invalid']);
  assert.deepEqual(run.flags,[]);
  assert.equal(run.imported,'saved');
  assert.equal(run.plans.length,2);
  assert.deepEqual(run.plans.find(plan => plan.id === 'imported'),{
    id: 'imported',stages: [{ kind: 'Rally',position: { room: 'W0N1',x: 20,y: 22 } }],
  });
  const plan = run.plans.find(plan => plan.id === 'local');
  assert.equal(plan.id,'local');
  assert.deepEqual(plan.stages.map(stage => stage.kind),['Rally','Form','Train','Portal','Claim','Hunt','Sign']);
  assert.equal(plan.stages[1].formation,'dh');
  assert.equal(plan.stages[1].direction,3);
  assert.equal(plan.stages[1].lockPosition,true);
  assert.deepEqual(plan.stages[1].targets,[{ room: 'W0N1',x: 20,y: 22 }]);
  assert.deepEqual(plan.stages[5].rooms,['W0N1','E0N1']);
  assert.equal(plan.stages[5].structures,'all');
}

module.exports = { verifyMissionPlan };

const assert = require('node:assert/strict');

function compareJointTrajectory(memory,forecast,couriers) {
  const trajectory = memory.pipelineJointTrajectories?.find(row => row.epoch === forecast.epoch);
  assert.ok(trajectory,'the production forecast input must be available for trajectory replay');
  assert.equal(trajectory.frames.length,forecast.through-forecast.epoch);
  const native = new Map(memory.pipelineRows.map(({ tick,probe }) => [tick,probe?.sharedService]));
  return couriers.map(courier => {
    const rows = trajectory.frames.flatMap(frame => {
      const predicted = frame.workers.find(worker => worker.request === courier.request);
      const observed = native.get(frame.tick);
      const actual = observed?.units.find(worker => worker.name === courier.request);
      return predicted && actual ? [{ tick: frame.tick,predicted,actual,calls: observed.calls.filter(call => call.name === courier.request) }] : [];
    });
    assert.ok(rows.length > 0,'expected forecast and native positions for '+courier.request);
    const difference = courier.firstDifference;
    const end = Math.max(difference?.predicted?.tick ?? 0,difference?.actual?.tick ?? 0);
    const firstPosition = rows.find(row => !samePosition(row.predicted,row.actual)) ?? null;
    const firstCargo = rows.find(row => row.predicted.energy !== row.actual.energy) ?? null;
    return { request: courier.request,firstPosition,firstCargo,positionConflict: positionConflict(native,courier.request,firstPosition),
      aroundFirstPosition: trafficWindow(trajectory.frames,native,firstPosition?.tick,3,4),
      aroundFirstCargo: trafficWindow(trajectory.frames,native,firstCargo?.tick,4,1),
      aroundFirstReceiptDifference: end ? rows.filter(row => row.tick >= end-12 && row.tick <= end+1) : [],
      aroundFirstReceiptTraffic: trafficWindow(trajectory.frames,native,end || undefined,12,1) };
  });
}
function trafficWindow(frames,native,tick,before,after) {
  if (tick === undefined) return [];
  return frames.filter(frame => frame.tick >= tick-before && frame.tick <= tick+after).map(frame => {
    const observed = native.get(frame.tick);
    return { ...frame,containers: observed?.containers ?? [],traffic: observed?.traffic ?? null,guidance: observed?.guidance ?? [],calls: observed?.calls ?? [],units: observed?.units ?? [] };
  });
}

function positionConflict(native,request,difference) {
  if (!difference) return null;
  const tick = difference.tick-1,observed = native.get(tick);
  const actor = observed?.units.find(unit => unit.name === request);
  const denial = observed?.traffic?.denied.find(row => row.unit === actor?.id);
  if (denial?.reason !== 'destination-conflict') return null;
  const [room,x,y] = difference.predicted.position;
  const winner = observed.traffic.accepted.find(move => sameTile(move.to,room,x,y) || sameTile(move.via,room,x,y));
  if (!winner) return null;
  return { tick,tile: [room,x,y],winner: observed.units.find(unit => unit.id === winner.unit)?.name ?? winner.order ?? winner.unit,
    owner: winner.owner,reason: denial.reason };
}

function sameTile(position,room,x,y) {
  return position?.room === room && position.x === x && position.y === y;
}

function samePosition(a,b) { return a.position.every((value,index) => value === b.position[index]); }
module.exports = { compareJointTrajectory,positionConflict };

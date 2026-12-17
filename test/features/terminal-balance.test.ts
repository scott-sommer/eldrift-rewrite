import { describe,expect,it } from 'vitest';
import { chooseSpecialTerminalMove } from '../../src/features/trade/terminal-special';
import { chooseTerminalBalance } from '../../src/features/trade/terminal-balance';
import type { TerminalBalanceRoom } from '../../src/features/trade/terminal-balance';

function room(name: string,overrides: Partial<TerminalBalanceRoom> = {}): TerminalBalanceRoom {
  return { name,energy: 100000,terminalEnergy: 10000,energyReserve: 5000,ready: true,free: 100000,
    used: 10000,minerals: 0,stock: {},...overrides };
}
const distance = (from: string) => from === 'near' ? 1 : 2;

describe('terminal balancing',() => {
  it('chooses a funded mineral donor when the closest offer cannot pay the transaction fee',() => {
    const sink = room('sink');
    const near = room('near',{ terminalEnergy: 5001,stock: { G: 1000 } });
    const far = room('far',{ stock: { G: 1000 } });
    const fee = () => 10;
    expect(chooseTerminalBalance([sink,near,far],['G'],distance,fee)).toMatchObject({
      from: { name: 'far' },to: { name: 'sink' },resource: 'G',quantity: 500,sourceFloor: 500,
    });
  });

  it('protects the emergency room energy floor including the transaction fee',() => {
    const sink = room('sink',{ energy: 50000 });
    const donor = room('donor',{ energy: 125050,terminalEnergy: 20000 });
    expect(chooseTerminalBalance([sink,donor],[],distance,() => 100)).toBeUndefined();
  });

  it('drains mineral overflow to the least occupied funded destination',() => {
    const donor = room('donor',{ minerals: 231000,stock: { O: 6000 } });
    const first = room('first',{ used: 42000 });
    const second = room('second',{ used: 25000 });
    expect(chooseTerminalBalance([donor,first,second],[],distance,() => 10)).toMatchObject({
      from: { name: 'donor' },to: { name: 'second' },resource: 'O',quantity: 5000,
    });
  });
});

describe('special terminal policies',() => {
  it('retains energy for a drain when blocked minerals need it for the fee',() => {
    const drain = room('drain',{ mode: 'drain',terminalEnergy: 110,stock: { G: 200,energy: 110 } });
    const normal = room('normal');
    expect(chooseSpecialTerminalMove([drain,normal],distance,quantity => quantity+11)).toBeUndefined();
  });

  it('keeps dedicated rooms out of evacuation destinations and does not draw from them to supply peers',() => {
    const drain = room('drain',{ mode: 'drain',stock: { G: 200 } });
    const upgrade = room('upgrade',{ mode: 'upgrade',stock: { XGH2O: 1700 } });
    expect(chooseSpecialTerminalMove([drain,upgrade],distance,() => 1)).toBeUndefined();
  });
});

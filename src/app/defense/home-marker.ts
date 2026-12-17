const defendName = /^Defend[0-9]*:([0-9])$/;

export function homeDefenseMarker(room: string) {
  const flags = Object.values(Game.flags).filter(flag => flag.pos.roomName === room)
    .sort((a,b) => a.name.localeCompare(b.name));
  for (const flag of flags) {
    const match = defendName.exec(flag.name);
    if (match) return { count: Number(match[1]),position: flag.pos };
  }
}

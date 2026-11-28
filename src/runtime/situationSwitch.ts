type Read = () => boolean;

let situations: Read = () => true;
let pressures: Read = () => true;

export const setSituationSwitches = (next: { situations: Read; pressures: Read }): void => {
  situations = next.situations;
  pressures = next.pressures;
};

export const situationsOn = (): boolean => situations();

export const pressuresOn = (): boolean => pressures();

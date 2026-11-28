let read: () => boolean = () => true;

export const setAgendaSwitch = (next: () => boolean): void => { read = next; };

export const agendasOn = (): boolean => read();

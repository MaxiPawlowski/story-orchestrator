import { couldNot, wrote, type WriteResult } from "@utils/writeResult";
import { getContext } from "./context";
import { groupChatsModule } from "./modules";

const trim = (value: unknown) => typeof value === "string" ? value.trim() : "";

export function getActiveGroup() {
  const { groupId, groups } = getContext();
  const id = trim(groupId);
  if (!id) return null;
  return groups.find((group) => trim(group.id) === id) ?? null;
}

export function resolveGroupMemberId(identifier: string): string | null {
  const search = identifier.trim().toLowerCase();
  const context = getContext();
  const id = trim(context.groupId);
  const group = id && search ? context.groups.find((entry) => trim(entry.id) === id) : null;
  if (!group) return null;
  const byAvatar = group.members.find((member) => member.toLowerCase() === search);
  if (byAvatar) return byAvatar;
  const named = new Set((context.characters ?? []).filter((entry) => entry.name?.trim().toLowerCase() === search).map((entry) => entry.avatar));
  return group.members.find((member) => named.has(member) || member.replace(/\.[a-z0-9]+$/i, "").toLowerCase() === search) ?? null;
}

// ST's /trigger reads a numeric argument as a group position and anything else through a fuzzy name
// search (group-chats.js findGroupMemberId, :353-417), so a member named "2" was member 2 and a
// missing name still generated whoever ST picked. The member is resolved here, exactly, to its position.
export function groupMemberPosition(name: string): WriteResult<{ position: number }> {
  const group = getActiveGroup();
  const wanted = trim(name).toLowerCase();
  if (!group || !wanted) return couldNot(group ? "no member was named" : "no group is open");
  const characters = getContext().characters ?? [];
  const positions = group.members.flatMap((member, position) => {
    const card = characters.find((entry) => entry.avatar === member);
    const names = [trim(card?.name).toLowerCase(), member.toLowerCase(), member.replace(/\.[a-z0-9]+$/i, "").toLowerCase()];
    return names.includes(wanted) ? [position] : [];
  });
  if (!positions.length) return couldNot(`"${trim(name)}" is not a member of this group`);
  if (positions.length > 1) return couldNot(`${positions.length} members of this group are called "${trim(name)}"`);
  return wrote({ position: positions[0] });
}

// The group is SHARED: `disabled_members` outlives the chat that wrote it, so the
// result has to say whether ST accepted the change rather than whether we meant it.
// `editGroup(id, false)` only schedules ST's 1 s debounced save, and `_save` never reads the
// server's answer (group-chats.js:140, 155). So a cast write answered `ok` before anything reached the
// server; a rollback's restore read as done while the group file still held the old flags. The save is
// made now and the server's copy read back: `null` is a read that could not answer, not a lost write.
async function readServerGroup(groupId: string): Promise<{ disabled_members?: unknown } | null> {
  try {
    const headers = getContext().getRequestHeaders?.() ?? {};
    const response = await fetch("/api/groups/all", { method: "POST", headers, cache: "no-cache" });
    if (!response.ok) return null;
    const groups: unknown = await response.json();
    return Array.isArray(groups) ? groups.find((group) => trim(group?.id) === trim(groupId)) ?? null : null;
  } catch {
    return null;
  }
}

async function announceGroupFlags(group: { id: string; members?: string[]; disabled_members?: string[] }): Promise<void> {
  const context = getContext();
  if (trim(context.groupId) === trim(group.id) && typeof document !== "undefined") {
    const disabled = new Set(group.disabled_members ?? []);
    const characters = context.characters ?? [];
    for (const member of group.members ?? []) {
      const chid = characters.findIndex((character) => character.avatar === member);
      if (chid < 0) continue;
      document.querySelectorAll(`.rm_group_members .group_member[data-chid="${String(chid)}"]`).forEach((row) => row.classList.toggle("disabled", disabled.has(member)));
    }
  }
  const updated = context.eventTypes.GROUP_UPDATED;
  if (updated) await context.eventSource.emit(updated);
}

async function saveGroupFlags(group: { id: string; members?: string[]; disabled_members?: string[] }): Promise<WriteResult<{ confirmed: boolean }>> {
  const wanted = [...(group.disabled_members ?? [])].sort();
  try {
    await groupChatsModule.editGroup(group.id, true, false);
  } catch (error) {
    return couldNot(`group ${group.id} could not be saved: ${error instanceof Error ? error.message : "the host refused the write"}`);
  }
  const saved = await readServerGroup(group.id);
  if (!saved) {
    await announceGroupFlags(group);
    return wrote({ confirmed: false });
  }
  const held = (Array.isArray(saved.disabled_members) ? saved.disabled_members.map(String) : []).sort();
  if (JSON.stringify(held) !== JSON.stringify(wanted)) return couldNot(`group ${group.id} was saved, but the server holds disabled ${JSON.stringify(held)}, so the change was lost`);
  await announceGroupFlags(group);
  return wrote({ confirmed: true });
}

export async function setGroupMembersDisabled(enable: string[], disable: string[]): Promise<WriteResult<{ group: string; confirmed: boolean }>> {
  const { groupId } = getContext();
  const group = getActiveGroup();
  if (!group || typeof groupId !== "string") return couldNot("no group is open");
  group.disabled_members = Array.isArray(group.disabled_members) ? group.disabled_members : [];
  const disabled = new Set(group.disabled_members);

  enable.forEach((identifier) => {
    const member = resolveGroupMemberId(identifier);
    if (member) disabled.delete(member);
  });
  disable.forEach((identifier) => {
    const member = resolveGroupMemberId(identifier);
    if (member) disabled.add(member);
  });

  group.disabled_members = [...disabled];
  const saved = await saveGroupFlags(group);
  return saved.ok ? wrote({ group: groupId, confirmed: saved.confirmed }) : saved;
}

const groupById = (groupId: string) => getContext().groups.find((group) => trim(group.id) === trim(groupId)) ?? null;

/** Put ONE member's flag back on the group the ledger RECORDED, which need not be the open one. */
export async function setGroupMemberDisabled(member: string, disabled: boolean, groupId?: string): Promise<WriteResult<{ member: string }>> {
  if (!groupId) {
    const result = await setGroupMembersDisabled(disabled ? [] : [member], disabled ? [member] : []);
    return result.ok ? wrote({ member }) : result;
  }
  const group = groupById(groupId);
  if (!group) return couldNot(`group ${groupId} is not on this install`);
  const flags = new Set(Array.isArray(group.disabled_members) ? group.disabled_members : []);
  if (disabled) flags.add(member);
  else flags.delete(member);
  group.disabled_members = [...flags];
  const saved = await saveGroupFlags(group);
  return saved.ok ? wrote({ member }) : saved;
}

/** Put several members' flags back on the RECORDED group in one save, so a restore lands whole or not at all. */
export async function setGroupMemberFlags(groupId: string, flags: Array<{ member: string; disabled: boolean }>): Promise<WriteResult<{ members: number }>> {
  const group = groupId ? groupById(groupId) : getActiveGroup();
  if (!group) return couldNot(`group ${groupId || "(open)"} is not on this install`);
  const disabled = new Set(Array.isArray(group.disabled_members) ? group.disabled_members : []);
  for (const flag of flags) {
    if (flag.disabled) disabled.add(flag.member);
    else disabled.delete(flag.member);
  }
  group.disabled_members = [...disabled];
  const saved = await saveGroupFlags(group);
  return saved.ok ? wrote({ members: flags.length }) : saved;
}

/** What the RECORDED group holds for one member (the open one when none is named), or null. */
export function readGroupMemberDisabled(member: string, groupId?: string): boolean | null {
  const group = groupId ? groupById(groupId) : getActiveGroup();
  return group ? (group.disabled_members ?? []).includes(member) : null;
}

const sameName = (left: unknown, right: string) => typeof left === "string" && left.trim().toLowerCase() === right.trim().toLowerCase();

export async function addGroupMembers(names: string[]): Promise<WriteResult<{ added: string[] }>> {
  const group = getActiveGroup();
  if (!group) return couldNot("no group is open");
  const characters = getContext().characters ?? [];
  const found = names.map((name) => ({ name, avatar: characters.find((character) => sameName(character.name, name))?.avatar ?? null }));
  const absent = found.filter((entry) => !entry.avatar).map((entry) => entry.name);
  if (absent.length) return couldNot(`there is no card named ${absent.join(", ")} on this install`);
  const avatars = found.map((entry) => entry.avatar as string).filter((avatar) => !group.members.includes(avatar));
  if (!avatars.length) return wrote({ added: [] });
  group.members = [...group.members, ...avatars];
  try {
    await groupChatsModule.editGroup(group.id, true, false);
  } catch (error) {
    return couldNot(`group ${group.id} could not be saved: ${error instanceof Error ? error.message : "the host refused the write"}`);
  }
  const saved = await readServerGroup(group.id) as { members?: unknown } | null;
  const held = Array.isArray(saved?.members) ? saved.members.map(String) : null;
  if (held && !avatars.every((avatar) => held.includes(avatar))) return couldNot(`group ${group.id} was saved, but the server does not hold ${avatars.join(", ")}`);
  return wrote({ added: found.filter((entry) => avatars.includes(entry.avatar as string)).map((entry) => entry.name) });
}

export async function openGroupById(groupId: string): Promise<WriteResult<{ group: string }>> {
  if (!groupById(groupId)) return couldNot(`group ${groupId} is not on this install`);
  try {
    const opened = await groupChatsModule.openGroupById(groupId);
    if (opened && trim(getContext().groupId) === trim(groupId)) return wrote({ group: groupId });
    return couldNot(`SillyTavern did not open group ${groupId}: a chat may still be saving or a reply is being written`);
  } catch (error) {
    return couldNot(`group ${groupId} could not be opened: ${error instanceof Error ? error.message : "the host refused"}`);
  }
}

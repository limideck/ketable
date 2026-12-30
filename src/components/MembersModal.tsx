import React, { useState } from 'react';
import { Pencil, Plus, Trash2, Users, X, Check } from 'lucide-react';
import type { TeamMember } from '../types';
import { uid } from '../utils/tableEngine';

interface MembersModalProps {
  members: TeamMember[];
  onChangeMembers: (next: TeamMember[]) => void;
  onClose: () => void;
}

const AVATAR_COLORS = [
  '#3370FF',
  '#1FA862',
  '#F08C00',
  '#8250DF',
  '#0891B2',
  '#E5484D',
  '#5B62E6',
  '#64748B',
];

function deriveInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  if (/^[A-Za-z\s]+$/.test(trimmed)) {
    const parts = trimmed.split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('');
  }
  return trimmed.slice(-2);
}

export function MembersModal({ members, onChangeMembers, onClose }: MembersModalProps) {
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newColor, setNewColor] = useState(AVATAR_COLORS[0]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editColor, setEditColor] = useState(AVATAR_COLORS[0]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const member: TeamMember = {
      id: uid('u'),
      name: trimmed,
      role: newRole.trim() || '成员',
      color: newColor,
      initials: deriveInitials(trimmed),
    };
    onChangeMembers([...members, member]);
    setNewName('');
    setNewRole('');
    setNewColor(AVATAR_COLORS[(members.length + 1) % AVATAR_COLORS.length]);
  };

  const startEdit = (m: TeamMember) => {
    setEditingId(m.id);
    setEditName(m.name);
    setEditRole(m.role);
    setEditColor(m.color);
  };

  const saveEdit = () => {
    if (!editingId || !editName.trim()) {
      setEditingId(null);
      return;
    }
    onChangeMembers(
      members.map((m) =>
        m.id === editingId
          ? {
              ...m,
              name: editName.trim(),
              role: editRole.trim() || '成员',
              color: editColor,
              initials: deriveInitials(editName),
            }
          : m
      )
    );
    setEditingId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-white rounded-xl border border-[#DEE0E3] shadow-[0_12px_36px_rgba(31,35,41,0.16)] overflow-hidden animate-fade-in-scale flex flex-col max-h-[82vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0] shrink-0">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#3370FF]" />
            <h3 className="text-[15px] font-semibold text-[#1F2329]">
              成员管理（{members.length}）
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#646A73] hover:bg-[#F5F6F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <form
            onSubmit={handleAdd}
            className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0] space-y-2.5"
          >
            <div className="text-[12.5px] font-semibold text-[#1F2329]">添加协作成员</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="姓名 / 昵称"
                className="px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
              />
              <input
                type="text"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                placeholder="角色（如 产品 / 开发）"
                className="px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-5 h-5 rounded-full transition-transform ${
                      newColor === c ? 'ring-2 ring-offset-2 ring-[#3370FF] scale-110' : ''
                    }`}
                    aria-label={`选择颜色 ${c}`}
                  />
                ))}
              </div>
              <button
                type="submit"
                disabled={!newName.trim()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#3370FF] text-white text-[12.5px] font-medium hover:bg-[#245BDB] disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                添加
              </button>
            </div>
          </form>

          <div className="space-y-1.5">
            {members.map((m) =>
              editingId === m.id ? (
                <div
                  key={m.id}
                  className="p-3 rounded-lg border border-[#3370FF] bg-[#F5F9FF] space-y-2"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="px-2 py-1 rounded border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
                    />
                    <input
                      type="text"
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value)}
                      className="px-2 py-1 rounded border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      {AVATAR_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setEditColor(c)}
                          style={{ backgroundColor: c }}
                          className={`w-4 h-4 rounded-full ${
                            editColor === c ? 'ring-2 ring-offset-1 ring-[#3370FF]' : ''
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={saveEdit}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#3370FF] text-white text-[12px]"
                      >
                        <Check className="w-3 h-3" />
                        保存
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2 py-1 rounded text-[#646A73] text-[12px] hover:bg-white"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#EBEDF0] bg-white"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-7 h-7 rounded-full text-white text-[11px] font-semibold flex items-center justify-center shrink-0"
                      style={{ backgroundColor: m.color }}
                    >
                      {m.initials}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#1F2329] truncate">
                        {m.name}
                      </div>
                      <div className="text-[11.5px] text-[#8F959E] truncate">{m.role}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(m)}
                      className="p-1.5 rounded text-[#646A73] hover:bg-[#F5F6F7] hover:text-[#3370FF]"
                      title="编辑成员"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {members.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onChangeMembers(members.filter((x) => x.id !== m.id))}
                        className="p-1.5 rounded text-[#8F959E] hover:text-[#C02E2E] hover:bg-[#FEECEC]"
                        title="移除成员"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckSquare,
  GitBranch,
  MessageSquare,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import { cn, formatDatePL, formatDateTimePL, isOverdue, toDateInputValue } from "@/lib/utils";
import type {
  ProcessInstanceDTO,
  ProcessTemplateDTO,
  TaskChecklistItem,
  TaskDTO,
  UserDTO,
  WorkspaceConfigDTO,
} from "@/lib/types";

interface BoardViewProps {
  config: WorkspaceConfigDTO;
  tasks: TaskDTO[];
  users: Pick<UserDTO, "id" | "name" | "colorHex" | "roleLabel">[];
  templates: ProcessTemplateDTO[];
  instances: ProcessInstanceDTO[];
  currentUserId: string;
}

const COLUMNS: Array<{
  key: "TODO" | "IN_PROGRESS" | "WAITING" | "DONE";
  label: string;
}> = [
  { key: "TODO", label: "Do zrobienia" },
  { key: "IN_PROGRESS", label: "W toku" },
  { key: "WAITING", label: "Czeka" },
  { key: "DONE", label: "Gotowe" },
];

const PRIORITY_META = {
  URGENT: { label: "Pilne", variant: "danger" as const },
  NORMAL: { label: "Normalne", variant: "default" as const },
  LOW: { label: "Niskie", variant: "info" as const },
};

export function BoardView({
  config,
  tasks,
  users,
  templates,
  instances,
  currentUserId,
}: BoardViewProps) {
  const router = useRouter();
  const [mobileCol, setMobileCol] = React.useState<"TODO" | "IN_PROGRESS" | "WAITING" | "DONE">(
    "TODO"
  );
  const [filterOwner, setFilterOwner] = React.useState("");
  const [filterCategory, setFilterCategory] = React.useState("");
  const [filterProcess, setFilterProcess] = React.useState("");

  // Launch process dialog
  const [launchOpen, setLaunchOpen] = React.useState(false);
  const [launchTemplateId, setLaunchTemplateId] = React.useState(templates[0]?.id || "");
  const [launchName, setLaunchName] = React.useState("");
  const [launchDate, setLaunchDate] = React.useState("");
  const [launching, setLaunching] = React.useState(false);
  const [launchErr, setLaunchErr] = React.useState<string | null>(null);

  // Task detail dialog
  const [selectedTask, setSelectedTask] = React.useState<TaskDTO | null>(null);
  const [editTitle, setEditTitle] = React.useState("");
  const [editDesc, setEditDesc] = React.useState("");
  const [editStatus, setEditStatus] = React.useState<TaskDTO["status"]>("TODO");
  const [editWaitingOn, setEditWaitingOn] = React.useState("");
  const [editPriority, setEditPriority] = React.useState<TaskDTO["priority"]>("NORMAL");
  const [editCategory, setEditCategory] = React.useState("");
  const [editOwnerId, setEditOwnerId] = React.useState("");
  const [editDueDate, setEditDueDate] = React.useState("");
  const [editChecklist, setEditChecklist] = React.useState<TaskChecklistItem[]>([]);
  const [newCheckItem, setNewCheckItem] = React.useState("");
  const [newNote, setNewNote] = React.useState("");
  const [savingTask, setSavingTask] = React.useState(false);

  // Quick new task dialog
  const [newTaskOpen, setNewTaskOpen] = React.useState(false);
  const [newTitle, setNewTitle] = React.useState("");
  const [newCat, setNewCat] = React.useState(config.taskCategoriesJson[0] || "Operacje");
  const [newOwner, setNewOwner] = React.useState(currentUserId);
  const [newPriority, setNewPriority] = React.useState<TaskDTO["priority"]>("NORMAL");
  const [newDue, setNewDue] = React.useState("");

  function openTask(task: TaskDTO) {
    setSelectedTask(task);
    setEditTitle(task.title);
    setEditDesc(task.description || "");
    setEditStatus(task.status);
    setEditWaitingOn(task.waitingOn || "");
    setEditPriority(task.priority);
    setEditCategory(task.category);
    setEditOwnerId(task.ownerId);
    setEditDueDate(toDateInputValue(task.dueDate));
    setEditChecklist(Array.isArray(task.checklistJson) ? task.checklistJson : []);
    setNewCheckItem("");
    setNewNote("");
  }

  const filteredTasks = React.useMemo(() => {
    return tasks.filter((t) => {
      if (filterOwner && t.ownerId !== filterOwner) return false;
      if (filterCategory && t.category !== filterCategory) return false;
      if (filterProcess && t.processInstanceId !== filterProcess) return false;
      return true;
    });
  }, [tasks, filterOwner, filterCategory, filterProcess]);

  async function handleSaveTask(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTask) return;
    setSavingTask(true);
    try {
      const res = await fetch(`/api/tasks/${selectedTask.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle,
          description: editDesc || null,
          status: editStatus,
          waitingOn: editWaitingOn || null,
          priority: editPriority,
          category: editCategory,
          ownerId: editOwnerId,
          dueDate: editDueDate ? new Date(editDueDate).toISOString() : null,
          checklistJson: editChecklist,
        }),
      });
      if (res.ok) {
        setSelectedTask(null);
        router.refresh();
      }
    } finally {
      setSavingTask(false);
    }
  }

  async function handleAddNote() {
    if (!selectedTask || !newNote.trim()) return;
    setSavingTask(true);
    try {
      const res = await fetch(`/api/tasks/${selectedTask.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: newNote.trim() }),
      });
      if (res.ok) {
        const created = await res.json();
        setSelectedTask({
          ...selectedTask,
          internalNotes: [created, ...selectedTask.internalNotes],
        });
        setNewNote("");
        router.refresh();
      }
    } finally {
      setSavingTask(false);
    }
  }

  async function handleDeleteTask() {
    if (!selectedTask) return;
    if (!window.confirm("Czy na pewno usunąć to zadanie?")) return;
    setSavingTask(true);
    try {
      await fetch(`/api/tasks/${selectedTask.id}`, { method: "DELETE" });
      setSelectedTask(null);
      router.refresh();
    } finally {
      setSavingTask(false);
    }
  }

  async function handleQuickMove(taskId: string, status: TaskDTO["status"]) {
    await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    router.refresh();
  }

  async function handleLaunchProcess(e: React.FormEvent) {
    e.preventDefault();
    setLaunchErr(null);
    setLaunching(true);
    try {
      const res = await fetch("/api/processes/instances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: launchTemplateId,
          name: launchName,
          targetDate: new Date(launchDate).toISOString(),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Błąd uruchamiania procesu");
      }
      setLaunchName("");
      setLaunchDate("");
      setLaunchOpen(false);
      router.refresh();
    } catch (err) {
      setLaunchErr(err instanceof Error ? err.message : "Wystąpił błąd");
    } finally {
      setLaunching(false);
    }
  }

  async function handleCompleteProcess(id: string) {
    await fetch(`/api/processes/instances/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "COMPLETED" }),
    });
    router.refresh();
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    setSavingTask(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle,
          category: newCat,
          ownerId: newOwner,
          priority: newPriority,
          dueDate: newDue ? new Date(newDue).toISOString() : null,
        }),
      });
      if (res.ok) {
        setNewTitle("");
        setNewDue("");
        setNewTaskOpen(false);
        router.refresh();
      }
    } finally {
      setSavingTask(false);
    }
  }

  const activeInstances = instances.filter((i) => i.status === "ACTIVE");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Tablica</h1>
          <p className="text-sm text-slate-500">
            Operacje zespołu i aktywne procesy cykliczne.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setLaunchTemplateId(templates[0]?.id || "");
              setLaunchOpen(true);
            }}
            disabled={templates.length === 0}
          >
            <Play className="h-3.5 w-3.5" />
            Uruchom proces z szablonu
          </Button>
          <Button size="sm" onClick={() => setNewTaskOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Nowe zadanie
          </Button>
        </div>
      </div>

      {/* Active Process Instances Widget */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <GitBranch className="h-4 w-4 text-slate-600" />
            Aktywne procesy cykliczne ({activeInstances.length})
          </CardTitle>
          <CardDescription>
            Postęp automatycznie wygenerowanych zadań na podstawie szablonów z Ustawień.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {activeInstances.length === 0 ? (
            <p className="py-3 text-sm text-slate-500">
              Brak aktywnych procesów. Kliknij „Uruchom proces z szablonu”, aby wygenerować
              zestaw zadań.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {activeInstances.map((inst) => {
                const pct =
                  inst.totalTasks > 0
                    ? Math.round((inst.completedTasks / inst.totalTasks) * 100)
                    : 0;
                return (
                  <div
                    key={inst.id}
                    className={cn(
                      "rounded-lg border p-3 transition-colors",
                      filterProcess === inst.id
                        ? "border-slate-900 bg-slate-50"
                        : "border-slate-200 bg-white"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setFilterProcess(filterProcess === inst.id ? "" : inst.id)
                        }
                        className="text-left"
                      >
                        <p className="text-sm font-semibold text-slate-900">{inst.name}</p>
                        <p className="text-xs text-slate-500">{inst.templateName}</p>
                      </button>
                      <Badge variant={pct === 100 ? "success" : "default"}>{pct}%</Badge>
                    </div>
                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: config.accentColorHex,
                        }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {inst.completedTasks}/{inst.totalTasks} · Finał:{" "}
                        {formatDatePL(inst.targetDate)}
                      </span>
                      {pct === 100 && (
                        <button
                          type="button"
                          onClick={() => handleCompleteProcess(inst.id)}
                          className="font-medium text-emerald-700 hover:underline"
                        >
                          Zakończ
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Filters */}
      <div className="grid gap-2 sm:grid-cols-3 lg:max-w-2xl">
        <Select value={filterOwner} onChange={(e) => setFilterOwner(e.target.value)}>
          <option value="">Wszyscy użytkownicy</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </Select>
        <Select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
          <option value="">Wszystkie kategorie</option>
          {config.taskCategoriesJson.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </Select>
        <Select value={filterProcess} onChange={(e) => setFilterProcess(e.target.value)}>
          <option value="">Wszystkie procesy</option>
          {instances.map((inst) => (
            <option key={inst.id} value={inst.id}>
              {inst.name}
            </option>
          ))}
        </Select>
      </div>

      {/* Mobile Column Switcher */}
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-200/70 p-1 lg:hidden">
        {COLUMNS.map((col) => {
          const count = filteredTasks.filter((t) => t.status === col.key).length;
          return (
            <button
              key={col.key}
              type="button"
              onClick={() => setMobileCol(col.key)}
              className={cn(
                "rounded-lg px-2 py-2 text-[11px] font-medium transition-colors",
                mobileCol === col.key
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600"
              )}
            >
              {col.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Kanban Grid */}
      <div className="grid gap-4 lg:grid-cols-4">
        {COLUMNS.map((col) => {
          const colTasks = filteredTasks.filter((t) => t.status === col.key);
          return (
            <div
              key={col.key}
              className={cn(
                "flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-100/70 p-3",
                mobileCol !== col.key && "hidden lg:flex"
              )}
            >
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  {col.label}
                </h2>
                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-600 shadow-sm">
                  {colTasks.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {colTasks.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">Brak zadań</p>
                ) : (
                  colTasks.map((task) => {
                    const pMeta = PRIORITY_META[task.priority];
                    const overdue = task.status !== "DONE" && isOverdue(task.dueDate);
                    const doneChecks = task.checklistJson.filter((c) => c.done).length;
                    return (
                      <div
                        key={task.id}
                        className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition-shadow hover:shadow"
                      >
                        <button
                          type="button"
                          onClick={() => openTask(task)}
                          className="w-full space-y-2 text-left"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={pMeta.variant}>{pMeta.label}</Badge>
                            <Badge variant="default">{task.category}</Badge>
                          </div>
                          <p className="text-sm font-medium leading-snug text-slate-900">
                            {task.title}
                          </p>
                          {task.processInstanceName && (
                            <p className="text-[11px] text-slate-500">
                              Proces: {task.processInstanceName}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold text-white"
                                style={{ backgroundColor: task.owner.colorHex }}
                              >
                                {task.owner.name.slice(0, 2).toUpperCase()}
                              </span>
                              <span className="text-xs text-slate-600">{task.owner.name}</span>
                            </div>
                            {task.dueDate && (
                              <span
                                className={cn(
                                  "text-[11px] font-medium",
                                  overdue ? "text-red-600" : "text-slate-500"
                                )}
                              >
                                {formatDatePL(task.dueDate)}
                              </span>
                            )}
                          </div>
                          {(task.checklistJson.length > 0 || task.internalNotes.length > 0) && (
                            <div className="flex items-center gap-3 text-[11px] text-slate-400">
                              {task.checklistJson.length > 0 && (
                                <span className="flex items-center gap-1">
                                  <CheckSquare className="h-3 w-3" />
                                  {doneChecks}/{task.checklistJson.length}
                                </span>
                              )}
                              {task.internalNotes.length > 0 && (
                                <span className="flex items-center gap-1">
                                  <MessageSquare className="h-3 w-3" />
                                  {task.internalNotes.length}
                                </span>
                              )}
                            </div>
                          )}
                        </button>
                        <div className="mt-2.5 flex items-center justify-end gap-1 border-t border-slate-100 pt-2">
                          <Select
                            className="h-7 py-0 text-[11px]"
                            value={task.status}
                            onChange={(e) =>
                              handleQuickMove(
                                task.id,
                                e.target.value as TaskDTO["status"]
                              )
                            }
                            aria-label="Zmień status"
                          >
                            {COLUMNS.map((c) => (
                              <option key={c.key} value={c.key}>
                                {c.label}
                              </option>
                            ))}
                          </Select>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Launch Process Dialog */}
      <Dialog
        open={launchOpen}
        onOpenChange={setLaunchOpen}
        title="Uruchom proces z szablonu"
        description="Wygeneruje zadania na tablicy z datami obliczonymi względem daty docelowej."
      >
        <form onSubmit={handleLaunchProcess} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Szablon procesu *
            </label>
            <Select
              required
              value={launchTemplateId}
              onChange={(e) => setLaunchTemplateId(e.target.value)}
            >
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name} ({tpl.stepsJson.length} kroków)
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Nazwa instancji *
            </label>
            <Input
              required
              value={launchName}
              onChange={(e) => setLaunchName(e.target.value)}
              placeholder="np. Edycja #2 — Lato"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Data docelowa (finał / premiera) *
            </label>
            <Input
              required
              type="date"
              value={launchDate}
              onChange={(e) => setLaunchDate(e.target.value)}
            />
          </div>
          {launchErr && <p className="text-xs text-red-600">{launchErr}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setLaunchOpen(false)}>
              Anuluj
            </Button>
            <Button type="submit" disabled={launching}>
              {launching ? "Generowanie..." : "Uruchom"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* New Task Dialog */}
      <Dialog
        open={newTaskOpen}
        onOpenChange={setNewTaskOpen}
        title="Nowe zadanie"
      >
        <form onSubmit={handleCreateTask} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Tytuł *</label>
            <Input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Właściciel
              </label>
              <Select value={newOwner} onChange={(e) => setNewOwner(e.target.value)}>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kategoria
              </label>
              <Select value={newCat} onChange={(e) => setNewCat(e.target.value)}>
                {config.taskCategoriesJson.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Priorytet
              </label>
              <Select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as TaskDTO["priority"])}
              >
                <option value="URGENT">Pilne</option>
                <option value="NORMAL">Normalne</option>
                <option value="LOW">Niskie</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Termin</label>
              <Input
                type="date"
                value={newDue}
                onChange={(e) => setNewDue(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setNewTaskOpen(false)}>
              Anuluj
            </Button>
            <Button type="submit" disabled={savingTask}>
              Utwórz
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Task Detail Dialog */}
      <Dialog
        open={Boolean(selectedTask)}
        onOpenChange={(open) => !open && setSelectedTask(null)}
        title="Szczegóły zadania"
        className="sm:max-w-2xl"
      >
        {selectedTask && (
          <div className="space-y-5">
            <form onSubmit={handleSaveTask} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Tytuł</label>
                <Input
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Opis</label>
                <Textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
                  <Select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as TaskDTO["status"])}
                  >
                    {COLUMNS.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                    <option value="ARCHIVED">Zarchiwizowane</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Priorytet
                  </label>
                  <Select
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as TaskDTO["priority"])}
                  >
                    <option value="URGENT">Pilne</option>
                    <option value="NORMAL">Normalne</option>
                    <option value="LOW">Niskie</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Właściciel
                  </label>
                  <Select value={editOwnerId} onChange={(e) => setEditOwnerId(e.target.value)}>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Termin</label>
                  <Input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Kategoria
                  </label>
                  <Select value={editCategory} onChange={(e) => setEditCategory(e.target.value)}>
                    {config.taskCategoriesJson.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Czeka na (opcjonalnie)
                  </label>
                  <Input
                    value={editWaitingOn}
                    onChange={(e) => setEditWaitingOn(e.target.value)}
                    placeholder="np. odpowiedź dostawcy"
                  />
                </div>
              </div>

              {/* Checklist */}
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold text-slate-700">Checklista</p>
                {editChecklist.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-sm text-slate-800">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() =>
                          setEditChecklist((prev) =>
                            prev.map((c) =>
                              c.id === item.id ? { ...c, done: !c.done } : c
                            )
                          )
                        }
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      <span className={item.done ? "line-through text-slate-400" : ""}>
                        {item.text}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setEditChecklist((prev) => prev.filter((c) => c.id !== item.id))
                      }
                      className="text-xs text-slate-400 hover:text-red-600"
                    >
                      Usuń
                    </button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <Input
                    value={newCheckItem}
                    onChange={(e) => setNewCheckItem(e.target.value)}
                    placeholder="Nowy punkt checklisty..."
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (!newCheckItem.trim()) return;
                        setEditChecklist((prev) => [
                          ...prev,
                          {
                            id: crypto.randomUUID(),
                            text: newCheckItem.trim(),
                            done: false,
                          },
                        ]);
                        setNewCheckItem("");
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (!newCheckItem.trim()) return;
                      setEditChecklist((prev) => [
                        ...prev,
                        {
                          id: crypto.randomUUID(),
                          text: newCheckItem.trim(),
                          done: false,
                        },
                      ]);
                      setNewCheckItem("");
                    }}
                  >
                    Dodaj
                  </Button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                  onClick={handleDeleteTask}
                  disabled={savingTask}
                >
                  <Trash2 className="h-4 w-4" />
                  Usuń
                </Button>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setSelectedTask(null)}>
                    Anuluj
                  </Button>
                  <Button type="submit" disabled={savingTask}>
                    Zapisz zmiany
                  </Button>
                </div>
              </div>
            </form>

            {/* Internal Notes */}
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Notatki wewnętrzne (tylko zespół)
              </p>
              <div className="flex gap-2">
                <Input
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Dodaj notatkę wewnętrzną..."
                />
                <Button variant="outline" onClick={handleAddNote} disabled={savingTask}>
                  Dodaj
                </Button>
              </div>
              <div className="space-y-2">
                {selectedTask.internalNotes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
                  >
                    <div className="mb-1 flex items-center justify-between text-slate-500">
                      <span className="font-semibold text-slate-700">
                        {note.author.name}
                      </span>
                      <span>{formatDateTimePL(note.createdAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-slate-800">{note.content}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

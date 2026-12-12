import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit2,
  FolderCog,
  Plus,
  Power,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../components/Toast";
import type { CalculationType, Category, CategoryType } from "../types/accounting";

type SectionTab = "income" | "expense" | "digital_pay";

export const CategoriesPage: React.FC = () => {
  const { showToast } = useToast();

  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<SectionTab>("income");

  // New category form
  const [newName, setNewName] = useState("");
  const [newCalcType, setNewCalcType] = useState<CalculationType>("direct_amount");
  const [adding, setAdding] = useState(false);

  // Edit category inline
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editCalcType, setEditCalcType] = useState<CalculationType>("direct_amount");

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listCategories(true);
      setCategories(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load categories", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const digitalPayParent = useMemo(
    () =>
      categories.find(
        (c) =>
          c.category_type === "expense" &&
          c.parent_category_id === null &&
          c.name.toUpperCase() === "DIGITAL PAY"
      ) || null,
    [categories]
  );

  const incomeCategories = useMemo(
    () =>
      categories
        .filter((c) => c.category_type === "income" && c.parent_category_id === null)
        .sort((a, b) => a.display_order - b.display_order || a.id - b.id),
    [categories]
  );

  const expenseCategories = useMemo(
    () =>
      categories
        .filter((c) => c.category_type === "expense" && c.parent_category_id === null)
        .sort((a, b) => a.display_order - b.display_order || a.id - b.id),
    [categories]
  );

  const digitalSubcategories = useMemo(
    () =>
      categories
        .filter(
          (c) =>
            c.category_type === "expense" &&
            digitalPayParent !== null &&
            c.parent_category_id === digitalPayParent.id
        )
        .sort((a, b) => a.display_order - b.display_order || a.id - b.id),
    [categories, digitalPayParent]
  );

  const displayedList =
    activeTab === "income"
      ? incomeCategories
      : activeTab === "expense"
      ? expenseCategories
      : digitalSubcategories;

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;

    setAdding(true);
    try {
      const categoryType: CategoryType = activeTab === "income" ? "income" : "expense";
      const parentId =
        activeTab === "digital_pay" ? digitalPayParent?.id ?? null : null;

      if (activeTab === "digital_pay" && !parentId) {
        showToast(
          "Please create a parent 'DIGITAL PAY' expense category first.",
          "error"
        );
        return;
      }

      const created = await api.createCategory({
        name: trimmed,
        category_type: categoryType,
        calculation_type: activeTab === "income" ? newCalcType : "direct_amount",
        parent_category_id: parentId,
      });
      setCategories((prev) => [...prev, created]);
      setNewName("");
      setNewCalcType("direct_amount");
      showToast(`Added '${created.name}'.`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to add category", "error");
    } finally {
      setAdding(false);
    }
  };

  const handleSaveEdit = async (cat: Category) => {
    const trimmed = editName.trim();
    if (!trimmed) {
      showToast("Category name cannot be empty.", "error");
      return;
    }
    try {
      const updated = await api.updateCategory(cat.id, {
        name: trimmed,
        calculation_type: activeTab === "income" ? editCalcType : cat.calculation_type,
      });
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? updated : c)));
      setEditingId(null);
      showToast(`Updated '${updated.name}'.`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update category", "error");
    }
  };

  const handleToggleActive = async (cat: Category) => {
    try {
      const updated = await api.updateCategory(cat.id, { is_active: !cat.is_active });
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? updated : c)));
      showToast(
        `${updated.name} is now ${updated.is_active ? "Active" : "Inactive"}.`,
        "info"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to toggle status", "error");
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= displayedList.length) return;

    const reordered = [...displayedList];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);

    const payload = reordered.map((c, idx) => ({ id: c.id, display_order: idx + 1 }));
    try {
      await api.reorderCategories(payload);
      const orderMap = new Map(payload.map((p) => [p.id, p.display_order]));
      setCategories((prev) =>
        prev.map((c) =>
          orderMap.has(c.id) ? { ...c, display_order: orderMap.get(c.id)! } : c
        )
      );
      showToast("Display order updated.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to reorder", "error");
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteCategory(deleteTarget.id);
      setCategories((prev) =>
        prev.filter(
          (c) => c.id !== deleteTarget.id && c.parent_category_id !== deleteTarget.id
        )
      );
      showToast(
        `Deleted '${deleteTarget.name}'. Historical records remain preserved.`,
        "success"
      );
      setDeleteTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete category", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <FolderCog className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">Category Management</h1>
            <p className="text-xs text-slate-500">
              Manage Income, Expense, and Digital Payment categories. Historical daily records
              are never altered when you rename, deactivate, or delete a category.
            </p>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="mt-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => {
              setActiveTab("income");
              setEditingId(null);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
              activeTab === "income"
                ? "bg-emerald-600 text-white shadow-sm"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            A. Income Categories ({incomeCategories.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("expense");
              setEditingId(null);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
              activeTab === "expense"
                ? "bg-red-600 text-white shadow-sm"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            B. Expense Categories ({expenseCategories.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("digital_pay");
              setEditingId(null);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
              activeTab === "digital_pay"
                ? "bg-blue-600 text-white shadow-sm"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            C. Digital Payment Subcategories ({digitalSubcategories.length})
          </button>
        </div>

        {/* Add Category Form */}
        <form onSubmit={(e) => void handleAddCategory(e)} className="mt-4 flex flex-wrap gap-3">
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={
              activeTab === "income"
                ? "New income category (e.g. OTHER CREDIT)"
                : activeTab === "expense"
                ? "New expense category (e.g. SALARY)"
                : "New Digital Pay account (e.g. PhonePe 4, Paytm)"
            }
            className="min-w-[240px] flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />

          {activeTab === "income" && (
            <select
              value={newCalcType}
              onChange={(e) => setNewCalcType(e.target.value as CalculationType)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium focus:border-blue-500 focus:outline-none"
            >
              <option value="direct_amount">Direct Amount</option>
              <option value="quantity_rate">Quantity × Rate</option>
            </select>
          )}

          <button
            type="submit"
            disabled={adding}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {adding ? "Adding..." : "Add Category"}
          </button>
        </form>
      </div>

      {/* Category Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <th className="px-4 py-3 text-center">Order</th>
                <th className="px-4 py-3">Category Name</th>
                <th className="px-4 py-3">Calculation Type</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                    Loading categories...
                  </td>
                </tr>
              ) : displayedList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    No categories in this section yet.
                  </td>
                </tr>
              ) : (
                displayedList.map((cat, idx) => {
                  const isEditing = editingId === cat.id;
                  return (
                    <tr key={cat.id} className={!cat.is_active ? "bg-slate-50/70 opacity-70" : ""}>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void handleMove(idx, -1)}
                            className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                            title="Move up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-6 text-center text-xs font-bold text-slate-600">
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            disabled={idx === displayedList.length - 1}
                            onClick={() => void handleMove(idx, 1)}
                            className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                            title="Move down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>

                      <td className="px-4 py-3 font-bold text-slate-900">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full max-w-xs rounded-lg border border-blue-400 px-2.5 py-1 text-sm"
                          />
                        ) : (
                          cat.name
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {isEditing && activeTab === "income" ? (
                          <select
                            value={editCalcType}
                            onChange={(e) =>
                              setEditCalcType(e.target.value as CalculationType)
                            }
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold"
                          >
                            <option value="direct_amount">Direct Amount</option>
                            <option value="quantity_rate">Quantity × Rate</option>
                          </select>
                        ) : (
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                            {cat.calculation_type === "quantity_rate"
                              ? "Quantity × Rate"
                              : "Direct Amount"}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            cat.is_active
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {cat.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>

                      <td className="px-5 py-3">
                        <div className="flex justify-end gap-1.5">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleSaveEdit(cat)}
                                className="rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
                                title="Save"
                              >
                                <Check className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                title="Cancel"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(cat.id);
                                  setEditName(cat.name);
                                  setEditCalcType(cat.calculation_type);
                                }}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                title="Edit category"
                              >
                                <Edit2 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleActive(cat)}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-amber-50 hover:text-amber-700"
                                title={cat.is_active ? "Deactivate" : "Activate"}
                              >
                                <Power className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(cat)}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-600"
                                title="Delete category"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Category"
        description={`Delete category "${deleteTarget?.name}"? All previously saved daily accounting records will keep their historical category names intact.`}
        confirmLabel="Delete Category"
        variant="danger"
        loading={deleting}
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

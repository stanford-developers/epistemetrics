"use client";

import { useState, useMemo, useEffect } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  flexRender,
  createColumnHelper,
  SortingState,
  ColumnFiltersState,
} from "@tanstack/react-table";
import { api } from "@/lib/api";
import { BrandoliniEntry } from "@/lib/types";
import { STATE_COLORS } from "@/lib/constants";

interface TriageTableProps {
  onSelectClaim: (claimId: string) => void;
}

const columnHelper = createColumnHelper<BrandoliniEntry>();

export default function TriageTable({ onSelectClaim }: TriageTableProps) {
  const [data, setData] = useState<BrandoliniEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [sorting, setSorting] = useState<SortingState>([
    { id: "brandolini_score", desc: true },
  ]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [epistemicStateFilter, setEpistemicStateFilter] = useState<string>("all");

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const result = await api.brandolini(68);
        setData(result);
      } catch (error) {
        console.error("Failed to fetch brandolini data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const columns = useMemo(
    () => [
      columnHelper.accessor("subject", {
        header: "Subject",
        cell: (info) => info.getValue(),
      }),
      columnHelper.accessor("predicate", {
        header: "Predicate",
        cell: (info) => info.getValue(),
      }),
      columnHelper.accessor("object", {
        header: "Object",
        cell: (info) => info.getValue(),
      }),
      columnHelper.accessor("epistemic_state", {
        header: "Epistemic State",
        cell: (info) => {
          const state = info.getValue();
          const color = STATE_COLORS[state] || "#6b7280";
          return (
            <span
              className="px-2 py-1 rounded text-xs font-medium"
              style={{
                backgroundColor: color + "22",
                color: color,
              }}
            >
              {state}
            </span>
          );
        },
      }),
      columnHelper.accessor("brandolini_score", {
        header: "Brandolini Score",
        cell: (info) => info.getValue().toFixed(4),
      }),
    ],
    []
  );

  const filteredData = useMemo(() => {
    let filtered = data;

    if (epistemicStateFilter !== "all") {
      filtered = filtered.filter(
        (item) => item.epistemic_state === epistemicStateFilter
      );
    }

    if (globalFilter) {
      const lowerFilter = globalFilter.toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.subject.toLowerCase().includes(lowerFilter) ||
          item.object.toLowerCase().includes(lowerFilter)
      );
    }

    return filtered;
  }, [data, epistemicStateFilter, globalFilter]);

  const table = useReactTable({
    data: filteredData,
    columns,
    state: {
      sorting,
      columnFilters,
      globalFilter,
    },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const uniqueEpistemicStates = useMemo(() => {
    const states = new Set(data.map((item) => item.epistemic_state));
    return Array.from(states).sort();
  }, [data]);

  const exportToCSV = () => {
    const headers = ["Subject", "Predicate", "Object", "Epistemic State", "Brandolini Score"];
    const rows = filteredData.map((item) => [
      item.subject,
      item.predicate,
      item.object,
      item.epistemic_state,
      item.brandolini_score.toFixed(4),
    ]);

    const csvContent = [
      headers.join(","),
      ...rows.map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
      ),
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `brandolini_triage_${Date.now()}.csv`);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading) {
    return (
      <div className="w-full bg-gray-950 p-6 rounded-lg">
        <div className="space-y-4">
          <div className="h-10 bg-gray-800 rounded animate-pulse"></div>
          <div className="h-10 bg-gray-800 rounded animate-pulse"></div>
          <div className="space-y-3">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="h-16 bg-gray-900 rounded animate-pulse"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full bg-gray-950 p-6 rounded-lg">
      <div className="mb-4 flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="flex flex-col sm:flex-row gap-4 flex-1 w-full sm:w-auto">
          <input
            type="text"
            placeholder="Search subject/object..."
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            className="px-4 py-2 bg-gray-900 border border-gray-800 rounded text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <select
            value={epistemicStateFilter}
            onChange={(e) => setEpistemicStateFilter(e.target.value)}
            className="px-4 py-2 bg-gray-900 border border-gray-800 rounded text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All States</option>
            {uniqueEpistemicStates.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </select>
        </div>
        <button
          onClick={exportToCSV}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors duration-200"
        >
          Export CSV
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="border-b border-gray-800">
                {headerGroup.headers.map((header) => (
                  <th
                    key={header.id}
                    className="px-4 py-3 text-left text-sm font-semibold text-gray-200 bg-gray-900 cursor-pointer hover:bg-gray-800 transition-colors"
                    onClick={header.column.getToggleSortingHandler()}
                  >
                    <div className="flex items-center gap-2">
                      {flexRender(
                        header.column.columnDef.header,
                        header.getContext()
                      )}
                      {header.column.getIsSorted() && (
                        <span>
                          {header.column.getIsSorted() === "desc" ? "\u2193" : "\u2191"}
                        </span>
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                onClick={() => onSelectClaim(row.original.id)}
                className="border-b border-gray-800 hover:bg-gray-900 cursor-pointer transition-colors"
              >
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    className="px-4 py-3 text-sm text-gray-300"
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {filteredData.length === 0 && !loading && (
        <div className="text-center py-8 text-gray-500">
          No results found
        </div>
      )}
    </div>
  );
}

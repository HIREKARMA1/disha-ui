"use client"

import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'react-hot-toast'
import { ChevronLeft, ChevronRight, Eye, EyeOff, Pencil, Plus, Power, X } from 'lucide-react'
import { apiClient } from '@/lib/api'
import { getErrorMessage } from '@/lib/error-handler'
import { EXECUTIVE_MODULES } from '@/lib/executiveModules'

type ExecutiveAccount = {
    id: string
    name: string
    email: string
    status: string
    permissions?: { modules?: string[] }
}

const PAGE_SIZE = 5
const VISIBLE_PERMISSIONS = 2
const MODULE_LABELS: Record<string, string> = Object.fromEntries(
    EXECUTIVE_MODULES.map((module) => [module.key, module.label])
)

const inputClass =
    'w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:bg-gray-100 disabled:text-gray-500 dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:disabled:bg-gray-800'

function ModalShell({
    title,
    onClose,
    children,
    maxWidth,
    zIndex = 'z-[100]',
    closeOnEscape = true,
}: {
    title: string
    onClose: () => void
    children: React.ReactNode
    maxWidth: string
    zIndex?: string
    closeOnEscape?: boolean
}) {
    useEffect(() => {
        if (!closeOnEscape) return
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [onClose, closeOnEscape])

    if (typeof document === 'undefined') return null

    return createPortal(
        <div
            className={`fixed inset-0 ${zIndex} flex items-center justify-center bg-black/40 p-4`}
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose()
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={title}
                className={`max-h-[90vh] w-full ${maxWidth} overflow-y-auto rounded-2xl bg-white shadow-2xl dark:bg-gray-800`}
            >
                <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4 dark:border-gray-700">
                    <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h2>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="rounded-lg p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>
                {children}
            </div>
        </div>,
        document.body
    )
}

function ExecutiveFormModal({
    account,
    onClose,
    onSaved,
}: {
    account: ExecutiveAccount | null
    onClose: () => void
    onSaved: () => Promise<void>
}) {
    const isEdit = account !== null
    const [name, setName] = useState(account?.name ?? '')
    const [email, setEmail] = useState(account?.email ?? '')
    const [password, setPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [modules, setModules] = useState<string[]>(account?.permissions?.modules ?? [])
    const [saving, setSaving] = useState(false)

    const toggleModule = (key: string, checked: boolean) =>
        setModules((current) => (checked ? [...current, key] : current.filter((item) => item !== key)))

    const submit = async (event: React.FormEvent) => {
        event.preventDefault()
        setSaving(true)
        try {
            if (isEdit && account) {
                await apiClient.client.patch(`/admins/executives/${account.id}`, { modules })
                toast.success('Executive permissions updated')
            } else {
                await apiClient.client.post('/admins/executives', {
                    name: name.trim(),
                    email: email.trim(),
                    password,
                    modules,
                })
                toast.success('Executive account created')
            }
            await onSaved()
            onClose()
        } catch (error) {
            toast.error(
                getErrorMessage(
                    error,
                    isEdit ? 'Could not update Executive account' : 'Could not create Executive account'
                )
            )
        } finally {
            setSaving(false)
        }
    }

    return (
        <ModalShell
            title={isEdit ? 'Edit Executive' : 'Add Executive'}
            onClose={onClose}
            maxWidth="max-w-md"
            zIndex="z-[110]"
        >
            <form onSubmit={submit} className="space-y-4 px-6 py-5">
                <div>
                    <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
                        Name <span className="text-red-500">*</span>
                    </label>
                    <input
                        required
                        disabled={isEdit}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Enter executive name"
                        className={inputClass}
                    />
                </div>
                <div>
                    <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
                        Email <span className="text-red-500">*</span>
                    </label>
                    <input
                        required
                        disabled={isEdit}
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter email address"
                        className={inputClass}
                    />
                </div>
                {!isEdit && (
                    <div>
                        <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
                            Temporary Password <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                            <input
                                required
                                minLength={8}
                                type={showPassword ? 'text' : 'password'}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Enter temporary password"
                                autoComplete="new-password"
                                className={`${inputClass} pr-10`}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((value) => !value)}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                            >
                                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                        </div>
                        <p className="mt-1 text-xs text-gray-500">Minimum 8 characters.</p>
                    </div>
                )}
                <div>
                    <p className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">Module Permissions</p>
                    <div className="grid grid-cols-3 gap-x-3 gap-y-3">
                        {EXECUTIVE_MODULES.map((module) => (
                            <label
                                key={module.key}
                                className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300"
                            >
                                <input
                                    type="checkbox"
                                    checked={modules.includes(module.key)}
                                    onChange={(e) => toggleModule(module.key, e.target.checked)}
                                    className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                />
                                {module.label}
                            </label>
                        ))}
                    </div>
                </div>
                <div className="flex justify-end gap-3 border-t border-gray-200 pt-4 dark:border-gray-700">
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={saving}
                        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                        {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Executive'}
                    </button>
                </div>
            </form>
        </ModalShell>
    )
}

export function ExecutiveAccountsModal({ onClose }: { onClose: () => void }) {
    const [accounts, setAccounts] = useState<ExecutiveAccount[]>([])
    const [loading, setLoading] = useState(true)
    const [page, setPage] = useState(1)
    const [formState, setFormState] = useState<{ account: ExecutiveAccount | null } | null>(null)
    const [pendingId, setPendingId] = useState<string | null>(null)

    const reload = useCallback(async () => {
        try {
            const response = await apiClient.client.get('/admins/executives')
            setAccounts(Array.isArray(response.data) ? response.data : [])
        } catch (error) {
            toast.error(getErrorMessage(error, 'Could not load Executive accounts'))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        void reload()
    }, [reload])

    const totalPages = Math.max(1, Math.ceil(accounts.length / PAGE_SIZE))
    const currentPage = Math.min(page, totalPages)
    const startIndex = (currentPage - 1) * PAGE_SIZE
    const visible = accounts.slice(startIndex, startIndex + PAGE_SIZE)

    const toggleActive = async (account: ExecutiveAccount) => {
        setPendingId(account.id)
        try {
            await apiClient.client.patch(`/admins/executives/${account.id}`, {
                active: account.status.toLowerCase() !== 'active',
            })
            await reload()
        } catch (error) {
            toast.error(getErrorMessage(error, 'Could not update Executive account'))
        } finally {
            setPendingId(null)
        }
    }

    return (
        <>
            <ModalShell title="Executive Accounts" onClose={onClose} maxWidth="max-w-4xl" closeOnEscape={!formState}>
                <div className="px-6 py-5">
                    <div className="mb-4 flex justify-end">
                        <button
                            type="button"
                            onClick={() => setFormState({ account: null })}
                            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                        >
                            <Plus className="h-4 w-4" />
                            Add Executive
                        </button>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
                        <table className="w-full text-left text-sm">
                            <thead className="bg-gray-50 text-xs font-semibold text-gray-600 dark:bg-gray-900 dark:text-gray-400">
                                <tr>
                                    <th className="px-4 py-3">Name</th>
                                    <th className="px-4 py-3">Email</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3">Permissions</th>
                                    <th className="px-4 py-3">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                                {loading && (
                                    <tr>
                                        <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                                            Loading executives...
                                        </td>
                                    </tr>
                                )}
                                {!loading && accounts.length === 0 && (
                                    <tr>
                                        <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                                            No executive accounts yet.
                                        </td>
                                    </tr>
                                )}
                                {visible.map((account) => {
                                    const isActive = account.status.toLowerCase() === 'active'
                                    const modules = account.permissions?.modules ?? []
                                    const shown = modules
                                        .slice(0, VISIBLE_PERMISSIONS)
                                        .map((key) => MODULE_LABELS[key] ?? key)
                                    const extra = modules.length - shown.length
                                    return (
                                        <tr key={account.id}>
                                            <td className="px-4 py-3">
                                                <div className="flex items-center gap-3">
                                                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700">
                                                        {account.name.charAt(0).toUpperCase()}
                                                    </span>
                                                    <span className="font-medium text-gray-900 dark:text-white">
                                                        {account.name}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{account.email}</td>
                                            <td className="px-4 py-3">
                                                <span
                                                    className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${
                                                        isActive
                                                            ? 'bg-green-100 text-green-700'
                                                            : 'bg-red-100 text-red-700'
                                                    }`}
                                                >
                                                    <span
                                                        className={`h-1.5 w-1.5 rounded-full ${
                                                            isActive ? 'bg-green-500' : 'bg-red-500'
                                                        }`}
                                                    />
                                                    {isActive ? 'Active' : 'Inactive'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-xs text-gray-700 dark:text-gray-300">
                                                {modules.length === 0 ? (
                                                    <span className="text-gray-400">No modules</span>
                                                ) : (
                                                    <>
                                                        <div>{shown.join(', ')}</div>
                                                        {extra > 0 && <div className="text-gray-500">+{extra} more</div>}
                                                    </>
                                                )}
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="flex gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setFormState({ account })}
                                                        className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                                                    >
                                                        <Pencil className="h-3 w-3" />
                                                        Edit
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={pendingId === account.id}
                                                        onClick={() => void toggleActive(account)}
                                                        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${
                                                            isActive
                                                                ? 'border-red-200 text-red-600 hover:bg-red-50'
                                                                : 'border-green-200 text-green-700 hover:bg-green-50'
                                                        }`}
                                                    >
                                                        {!isActive && <Power className="h-3 w-3" />}
                                                        {isActive ? 'Deactivate' : 'Activate'}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>

                    <div className="mt-4 flex items-center justify-between text-xs text-gray-500">
                        <span>
                            {accounts.length === 0
                                ? 'Showing 0 executives'
                                : `Showing ${startIndex + 1}–${startIndex + visible.length} of ${accounts.length} executives`}
                        </span>
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                disabled={currentPage <= 1}
                                onClick={() => setPage(currentPage - 1)}
                                aria-label="Previous page"
                                className="rounded-md border border-gray-300 p-1.5 disabled:opacity-40"
                            >
                                <ChevronLeft className="h-4 w-4" />
                            </button>
                            <span className="rounded-md bg-blue-600 px-2.5 py-1 font-semibold text-white">
                                {currentPage}
                            </span>
                            <button
                                type="button"
                                disabled={currentPage >= totalPages}
                                onClick={() => setPage(currentPage + 1)}
                                aria-label="Next page"
                                className="rounded-md border border-gray-300 p-1.5 disabled:opacity-40"
                            >
                                <ChevronRight className="h-4 w-4" />
                            </button>
                        </div>
                    </div>
                </div>
            </ModalShell>

            {formState && (
                <ExecutiveFormModal
                    account={formState.account}
                    onClose={() => setFormState(null)}
                    onSaved={reload}
                />
            )}
        </>
    )
}

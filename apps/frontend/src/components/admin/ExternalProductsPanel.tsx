import { Link, useNavigate } from 'react-router-dom';
import {
  Archive,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { btn, btnDanger, btnPrimary } from './local-affiliate/styles';
import { EmptyState, ErrorNote, Spinner, StatusBadge, formatDate } from '../local-affiliate/ui';
import {
  useAdminExternalProducts,
  useDeleteExternalProduct,
  useSetExternalProductStatus,
} from '../../services/external-products/hooks';
import type { ExternalProduct } from '../../services/external-products';

function variantLabel(product: ExternalProduct): string {
  if (product.audienceScope !== 'SPECIFIC') return 'All businesses';

  const parts: string[] = [];
  if (product.membershipMode === 'ALL') {
    parts.push('All memberships');
  } else {
    const audiences = product.membershipAudiences ?? [];
    const chunks = audiences.slice(0, 2).map((audience) => {
      const plan = audience.membershipPlan?.name ?? 'Plan';
      const tier = audience.tier === 'ProPlus' ? 'Pro+' : audience.tier;
      return `${plan} · ${tier}`;
    });
    parts.push(
      chunks.length
        ? audiences.length > 2
          ? `${chunks.join(', ')} +${audiences.length - 2}`
          : chunks.join(', ')
        : 'No memberships',
    );
  }

  if (product.accessPassMode === 'ALL') {
    parts.push('All access passes');
  } else {
    const passes = product.accessPassAudiences ?? [];
    const chunks = passes.slice(0, 2).map((audience) => audience.accessPlan?.name ?? 'Pass');
    parts.push(
      chunks.length
        ? passes.length > 2
          ? `${chunks.join(', ')} +${passes.length - 2}`
          : chunks.join(', ')
        : 'No access passes',
    );
  }

  return parts.join(' · ');
}

export default function ExternalProductsPanel() {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useAdminExternalProducts();
  const setStatus = useSetExternalProductStatus();
  const remove = useDeleteExternalProduct();
  const products = data?.data ?? [];

  const changeStatus = (
    product: ExternalProduct,
    action: 'publish' | 'unpublish' | 'archive',
  ) => setStatus.mutate({ id: product.id, action });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-gray-200/80 bg-white p-3 sm:p-4">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">External products</h3>
          <p className="mt-0.5 text-[11px] text-gray-500 sm:text-xs">
            Partner products shown on the business dashboard, gated by membership plan and
            variant.
          </p>
        </div>
        <button
          className={btnPrimary}
          onClick={() => navigate('/admin/external-products/new')}
        >
          <Plus className="h-3 w-3" /> New external product
        </button>
      </div>

      {isLoading ? (
        <Spinner label="Loading external products…" />
      ) : isError ? (
        <ErrorNote message="Could not load external products." />
      ) : products.length === 0 ? (
        <EmptyState
          title="No external products yet"
          description="Create a partner product, choose the membership variants that can see it, then publish."
          action={
            <button
              className={btnPrimary}
              onClick={() => navigate('/admin/external-products/new')}
            >
              <Plus className="h-3 w-3" /> Create the first product
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200/80 bg-white">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead>
              <tr className="border-b border-gray-200/80 bg-gray-50/70 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                <th className="px-3 py-2">Product</th>
                <th className="px-3 py-2">Visible to</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Updated</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {products.map((product) => {
                const busy =
                  (setStatus.isPending && setStatus.variables?.id === product.id) ||
                  (remove.isPending && remove.variables === product.id);
                return (
                  <tr key={product.id} className="hover:bg-gray-50/60">
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {product.logoUrl ? (
                          <img
                            src={product.logoUrl}
                            alt=""
                            className="h-8 w-8 rounded-lg border border-gray-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-100 text-[10px] font-bold text-gray-500">
                            {product.title.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-gray-900">
                            {product.title}
                          </p>
                          <p className="max-w-[240px] truncate text-[10px] text-gray-500">
                            {product.subtitle || product.description || '—'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-gray-600">
                      {variantLabel(product)}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={product.status} />
                    </td>
                    <td className="px-3 py-2 text-[11px] text-gray-500">
                      {formatDate(product.updatedAt)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <Link
                          to={`/admin/external-products/${product.id}/edit`}
                          className={btn}
                          title="Edit"
                        >
                          <Pencil className="h-3 w-3" />
                        </Link>
                        {product.status === 'PUBLISHED' ? (
                          <button
                            type="button"
                            className={btn}
                            disabled={busy}
                            onClick={() => changeStatus(product, 'unpublish')}
                            title="Unpublish"
                          >
                            {busy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <EyeOff className="h-3 w-3" />
                            )}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={btn}
                            disabled={busy || product.status === 'ARCHIVED'}
                            onClick={() => changeStatus(product, 'publish')}
                            title="Publish"
                          >
                            {busy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Eye className="h-3 w-3" />
                            )}
                          </button>
                        )}
                        {product.status !== 'ARCHIVED' ? (
                          <button
                            type="button"
                            className={btn}
                            disabled={busy}
                            onClick={() => changeStatus(product, 'archive')}
                            title="Archive"
                          >
                            <Archive className="h-3 w-3" />
                          </button>
                        ) : null}
                        {product.websiteUrl ? (
                          <a
                            href={product.websiteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={btn}
                            title="Open website"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                        <button
                          type="button"
                          className={btnDanger}
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm(`Delete "${product.title}"?`)) {
                              remove.mutate(product.id);
                            }
                          }}
                          title="Delete"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

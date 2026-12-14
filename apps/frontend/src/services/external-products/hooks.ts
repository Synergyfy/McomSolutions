import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  externalProductsApi,
  type ExternalProductInput,
} from './index';

const keys = {
  mine: ['external-products', 'mine'] as const,
  admin: ['admin', 'external-products'] as const,
  adminOne: (id: string) => ['admin', 'external-products', id] as const,
};

export const useExternalProducts = () =>
  useQuery({
    queryKey: keys.mine,
    queryFn: externalProductsApi.listMine,
  });

export const useAdminExternalProducts = () =>
  useQuery({
    queryKey: keys.admin,
    queryFn: externalProductsApi.adminList,
  });

export const useAdminExternalProduct = (id: string) =>
  useQuery({
    queryKey: keys.adminOne(id),
    queryFn: () => externalProductsApi.adminGet(id),
    enabled: !!id,
  });

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: keys.admin });
    queryClient.invalidateQueries({ queryKey: keys.mine });
  };
}

export const useCreateExternalProduct = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: ExternalProductInput) => externalProductsApi.create(data),
    onSuccess: invalidate,
  });
};

export const useUpdateExternalProduct = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<ExternalProductInput> }) =>
      externalProductsApi.update(id, data),
    onSuccess: invalidate,
  });
};

export const useSetExternalProductStatus = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      id,
      action,
    }: {
      id: string;
      action: 'publish' | 'unpublish' | 'archive';
    }) => externalProductsApi[action](id),
    onSuccess: invalidate,
  });
};

export const useDeleteExternalProduct = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => externalProductsApi.remove(id),
    onSuccess: invalidate,
  });
};

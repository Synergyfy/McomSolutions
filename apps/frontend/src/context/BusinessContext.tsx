import React, { createContext, useContext, useState, useEffect } from 'react';
import { useAllBusinesses, useDeleteBusiness } from '../services/business/hooks';
import { formatMembership } from '../lib/membership';

export interface Business {
  id: string;
  name: string;
  membership: string;
  source: string;
  joined: string;
}

interface BusinessContextType {
  businesses: Business[];
  deleteBusiness: (id: string) => void;
  loading: boolean;
}

const BusinessContext = createContext<BusinessContextType | undefined>(undefined);

export function BusinessProvider({ children }: { children: React.ReactNode }) {
  const { data: rawBusinesses, isLoading: loading } = useAllBusinesses();
  const deleteBusinessMutation = useDeleteBusiness();
  const [businesses, setBusinesses] = useState<Business[]>([]);

  useEffect(() => {
    const list = Array.isArray(rawBusinesses)
      ? rawBusinesses
      : Array.isArray(rawBusinesses?.data)
        ? rawBusinesses.data
        : [];

    if (list.length > 0) {
      const mapped: Business[] = list.map((b: any) => ({
        id: b.id,
        name: b.businessName,
        membership: formatMembership(b.membershipLevel || 'Bronze', b.membershipTier),
        source: b.businessType || 'Onboarded',
        joined: b.createdAt ? new Date(b.createdAt).toISOString().split('T')[0] : '',
      }));
      setBusinesses(mapped);
    } else {
      setBusinesses([]);
    }
  }, [rawBusinesses]);

  const deleteBusiness = async (id: string) => {
    try {
      await deleteBusinessMutation.mutateAsync(id);
    } catch (err) {
      console.error('Error deleting business:', err);
    }
  };

  return (
    <BusinessContext.Provider value={{ businesses, deleteBusiness, loading }}>
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusinesses() {
  const context = useContext(BusinessContext);
  if (context === undefined) {
    throw new Error('useBusinesses must be used within a BusinessProvider');
  }
  return context;
}
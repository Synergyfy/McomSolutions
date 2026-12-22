import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DashboardBusinessProfile from './DashboardBusinessProfile';

const {
  profileMock,
  updateProfileMock,
  sectorsMock,
  categoriesMock,
  subcategoriesMock,
} = vi.hoisted(() => ({
  profileMock: vi.fn(),
  updateProfileMock: vi.fn(),
  sectorsMock: vi.fn(),
  categoriesMock: vi.fn(),
  subcategoriesMock: vi.fn(),
}));

vi.mock('../services/business/hooks', () => ({
  useProfile: () => profileMock(),
  useUpdateProfile: () => ({ mutateAsync: updateProfileMock }),
  useGenerateApiKey: () => ({ mutateAsync: vi.fn() }),
  useUploadBusinessFile: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('../hooks/useAuthenticatedAssetUrl', () => ({
  useAuthenticatedAssetUrl: () => '',
}));

vi.mock('../services/referrals/hooks', () => ({
  useReferralInfo: () => ({ data: null, isLoading: false }),
}));

vi.mock('../hooks/useCategoryData', () => ({
  useGetSectors: () => sectorsMock(),
  useGetCategoriesBySector: (sectorId?: string) => categoriesMock(sectorId),
  useGetSubCategoriesByCategory: (categoryId?: string) => subcategoriesMock(categoryId),
}));

vi.mock('./ReferralLinkCard', () => ({ default: () => null }));
vi.mock('./ImageCropModal', () => ({
  default: () => null,
  dataUrlToFile: vi.fn(),
}));

const sectors = [
  { id: 'sec-retail', name: 'Retail & Fashion' },
  { id: 'sec-food', name: 'Food & Drink' },
];

const categoriesBySector: Record<string, Array<{ id: string; name: string; sectorId: string }>> = {
  'sec-retail': [
    { id: 'cat-accessories', name: 'Accessories & Gifts', sectorId: 'sec-retail' },
  ],
  'sec-food': [{ id: 'cat-cafe', name: 'Cafés & Coffee', sectorId: 'sec-food' }],
};

const subcategoriesByCategory: Record<
  string,
  Array<{ id: string; name: string; categoryId: string }>
> = {
  'cat-accessories': [
    { id: 'sub-accessories', name: 'Accessories', categoryId: 'cat-accessories' },
  ],
  'cat-cafe': [{ id: 'sub-coffee', name: 'Coffee Shops', categoryId: 'cat-cafe' }],
};

function renderProfile() {
  return render(<DashboardBusinessProfile />);
}

const baseProfile = {
  businessName: 'Test',
  businessType: 'products',
  description: 'Test desc',
  email: 'testman00@gmail.com',
  phone: '+44 7700 90002334',
  country: 'United States',
  address: '21 Palestine Street',
  postcode: 'SW1A 1AA',
  website: '',
  openingHours: 'Monday: 09:00 - 17:00, Tuesday: 09:00 - 17:00',
  industry: 'sec-retail',
  category: 'cat-accessories',
  subCategory: 'sub-accessories',
  sectorId: null,
  categoryId: null,
  subCategoryId: null,
  sector: null,
  categoryRef: null,
  subCategoryRef: null,
};

describe('DashboardBusinessProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    profileMock.mockReturnValue({
      isLoading: false,
      data: { ...baseProfile },
    });
    sectorsMock.mockReturnValue({ data: sectors, isLoading: false, error: null });
    categoriesMock.mockImplementation((sectorId?: string) => ({
      data: sectorId ? categoriesBySector[sectorId] ?? [] : [],
      isLoading: false,
      error: null,
    }));
    subcategoriesMock.mockImplementation((categoryId?: string) => ({
      data: categoryId ? subcategoriesByCategory[categoryId] ?? [] : [],
      isLoading: false,
      error: null,
    }));
    updateProfileMock.mockResolvedValue({});
  });

  it('shows catalogue names instead of raw ids and fixes country to the UK', async () => {
    renderProfile();

    expect(await screen.findByText('Retail & Fashion')).toBeInTheDocument();
    expect(await screen.findByText('Accessories & Gifts')).toBeInTheDocument();
    expect(await screen.findByText('Accessories')).toBeInTheDocument();
    expect(screen.getByText('United Kingdom')).toBeInTheDocument();
    expect(screen.queryByText('sec-retail')).not.toBeInTheDocument();
  });

  it('renders labelled dropdowns, fixed country, hours editor, and UK postcode validation', async () => {
    renderProfile();
    fireEvent.click(screen.getByRole('button', { name: /edit profile/i }));

    const nameInput = document.getElementById('profile-business-name') as HTMLInputElement;
    const typeSelect = document.getElementById('profile-business-type') as HTMLSelectElement;
    const descriptionInput = document.getElementById('profile-description') as HTMLTextAreaElement;
    expect(nameInput.value).toBe('Test');
    expect(typeSelect.value).toBe('products');
    expect(descriptionInput.value).toBe('Test desc');
    expect(screen.getByText('Business Name')).toBeInTheDocument();
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.getAllByLabelText('About this field').length).toBeGreaterThan(0);

    const industrySelect = document.getElementById('profile-industry') as HTMLSelectElement;
    const categorySelect = document.getElementById('profile-category') as HTMLSelectElement;
    const subCategorySelect = document.getElementById('profile-subcategory') as HTMLSelectElement;
    expect(industrySelect.tagName).toBe('SELECT');
    expect(industrySelect.value).toBe('sec-retail');
    expect(categorySelect.tagName).toBe('SELECT');
    expect(categorySelect.value).toBe('cat-accessories');
    expect(subCategorySelect.tagName).toBe('SELECT');
    expect(subCategorySelect.value).toBe('sub-accessories');

    const countrySelect = document.getElementById('profile-country') as HTMLSelectElement;
    expect(countrySelect).toBeDisabled();
    expect(countrySelect.value).toBe('United Kingdom');

    const switches = screen.getAllByRole('switch');
    expect(switches).toHaveLength(7);
    expect(switches[0]).toHaveAttribute('aria-checked', 'true');
    expect(switches[6]).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByLabelText('Monday opening time')).toHaveValue('09:00');

    const postcodeInput = document.getElementById('profile-postcode') as HTMLInputElement;
    fireEvent.change(postcodeInput, { target: { value: '12345' } });
    fireEvent.blur(postcodeInput);
    expect(screen.getByRole('alert')).toHaveTextContent(/valid UK postcode/i);
  });

  it('saves catalogue selections and the structured business hours', async () => {
    renderProfile();
    fireEvent.click(screen.getByRole('button', { name: /edit profile/i }));

    const industrySelect = document.getElementById('profile-industry') as HTMLSelectElement;
    fireEvent.change(industrySelect, { target: { value: 'sec-food' } });

    await waitFor(() => {
      const categorySelect = document.getElementById('profile-category') as HTMLSelectElement;
      expect(categorySelect).not.toBeDisabled();
    });
    fireEvent.change(document.getElementById('profile-category')!, {
      target: { value: 'cat-cafe' },
    });

    await waitFor(() => {
      const subCategorySelect = document.getElementById('profile-subcategory') as HTMLSelectElement;
      expect(subCategorySelect).not.toBeDisabled();
    });
    fireEvent.change(document.getElementById('profile-subcategory')!, {
      target: { value: 'sub-coffee' },
    });

    fireEvent.click(screen.getByRole('button', { name: /open 24\/7/i }));
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => expect(updateProfileMock).toHaveBeenCalledTimes(1));
    expect(updateProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({
        sectorId: 'sec-food',
        industry: 'Food & Drink',
        categoryId: 'cat-cafe',
        category: 'Cafés & Coffee',
        subCategoryId: 'sub-coffee',
        subCategory: 'Coffee Shops',
        openingHours: 'Open 24/7',
      }),
    );
  });

  it('saves Standard Hours when selected for the first time on a profile with no saved hours', async () => {
    profileMock.mockReturnValue({
      isLoading: false,
      data: { ...baseProfile, openingHours: '' },
    });
    renderProfile();
    fireEvent.click(screen.getByRole('button', { name: /edit profile/i }));

    fireEvent.click(screen.getByRole('button', { name: /standard hours/i }));
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() =>
      expect(updateProfileMock).toHaveBeenCalledWith(
        expect.objectContaining({ openingHours: 'Mon-Fri 09:00 - 17:00' }),
      ),
    );
    expect(await screen.findByText('Mon-Fri 09:00 - 17:00')).toBeInTheDocument();
  });
});

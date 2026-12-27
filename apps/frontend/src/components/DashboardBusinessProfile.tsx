import React, { useState, useEffect, useRef } from 'react';
import {
  Building2, Globe, MapPin, Phone, Mail, Link2,
  Instagram, CheckCircle2, AlertCircle,
  Edit2, Upload, ShieldCheck, Camera, ExternalLink, Loader2, Clock,
} from 'lucide-react';
import { useProfile, useUpdateProfile, useGenerateApiKey, useUploadBusinessFile } from '../services/business/hooks';
import { useAuthenticatedAssetUrl } from '../hooks/useAuthenticatedAssetUrl';
import { useReferralInfo } from '../services/referrals/hooks';
import {
  useGetSectors,
  useGetCategoriesBySector,
  useGetSubCategoriesByCategory,
} from '../hooks/useCategoryData';
import {
  parseBusinessHours,
  serializeBusinessHours,
  createDefaultBusinessHours,
  type BusinessHoursValue,
} from '../lib/businessHours';
import {
  isValidUkPostcode,
  normalizeUkPostcode,
  validatePostcode,
} from '../lib/validation';
import ReferralLinkCard from './ReferralLinkCard';
import ImageCropModal, { dataUrlToFile } from './ImageCropModal';
import GoogleBusinessVerifyModal from './business/GoogleBusinessVerifyModal';
import BusinessHoursEditor from './BusinessHoursEditor';
import FieldTooltip from './common/FieldTooltip';

/** Flat profile fields that are saved verbatim when edited. */
const EDITABLE_PROFILE_FIELDS = [
  'businessName',
  'businessType',
  'description',
  'phone',
  'address',
  'postcode',
  'website',
  'socialMedia',
] as const;

const UK_COUNTRY = 'United Kingdom';

const BUSINESS_TYPE_OPTIONS = [
  { value: 'products', label: 'Products' },
  { value: 'services', label: 'Services' },
  { value: 'both', label: 'Products & Services' },
];

function formatBusinessTypeLabel(value: string): string {
  const match = BUSINESS_TYPE_OPTIONS.find(
    (option) => option.value === value.trim().toLowerCase(),
  );
  return match?.label || value || 'Not specified';
}

interface CatalogueItem {
  id: string;
  name: string;
}

function findCatalogueMatch<T extends CatalogueItem>(
  items: T[],
  candidateId: string,
  candidateLabel: string,
): T | undefined {
  const id = (candidateId || '').trim().toLowerCase();
  const label = (candidateLabel || '').trim().toLowerCase();
  if (id) {
    const byId = items.find((item) => item.id.toLowerCase() === id);
    if (byId) return byId;
  }
  const needle = label || id;
  if (!needle) return undefined;
  return items.find((item) => {
    const name = item.name.trim().toLowerCase();
    return (
      name === needle ||
      item.id.toLowerCase() === needle ||
      name.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') === needle
    );
  });
}

interface BusinessProfileData {
  businessName?: string | null;
  businessType?: string | null;
  description?: string | null;
  email?: string | null;
  phone?: string | null;
  country?: string | null;
  address?: string | null;
  postcode?: string | null;
  website?: string | null;
  openingHours?: string | null;
  socialMedia?: string | null;
  industry?: string | null;
  category?: string | null;
  subCategory?: string | null;
  sectorId?: string | null;
  categoryId?: string | null;
  subCategoryId?: string | null;
  sector?: { id: string; name: string } | null;
  categoryRef?: { id: string; name: string } | null;
  subCategoryRef?: { id: string; name: string } | null;
  isOnGoogle?: boolean;
  apiKey?: string | null;
  logoUrl?: string | null;
  bannerUrl?: string | null;
}

function FormLabel({
  htmlFor,
  children,
  tooltip,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  tooltip: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-gray-400"
    >
      <span>{children}</span>
      <FieldTooltip text={tooltip} label="About this field" />
    </label>
  );
}

export default function DashboardBusinessProfile() {
  const { data: profile, isLoading: loading, refetch: refetchProfile } = useProfile();
  const [showGoogleVerify, setShowGoogleVerify] = useState(false);
  const profileData = profile as BusinessProfileData | undefined;
  const { data: referralInfo, isLoading: referralLoading } = useReferralInfo();
  const { mutateAsync: updateProfile } = useUpdateProfile();
  const { mutateAsync: generateApiKey } = useGenerateApiKey();
  const uploadLogoMutation = useUploadBusinessFile();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [logoSuccess, setLogoSuccess] = useState(false);
  const [bannerSuccess, setBannerSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [cropSrc, setCropSrc] = useState('');
  const [cropTarget, setCropTarget] = useState<'logo' | 'banner'>('logo');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [postcodeTouched, setPostcodeTouched] = useState(false);
  const [formData, setFormData] = useState({
    businessName: '',
    businessType: '',
    description: '',
    email: '',
    phone: '',
    address: '',
    postcode: '',
    website: '',
    socialMedia: '',
    industry: '',
    category: '',
    subCategory: '',
    sectorId: '',
    categoryId: '',
    subCategoryId: '',
    isOnGoogle: false,
    apiKey: '',
    logoUrl: '',
    bannerUrl: '',
  });
  // Last values loaded from the server — used to send only fields that changed.
  const baselineRef = useRef<typeof formData | null>(null);

  const [hours, setHours] = useState<BusinessHoursValue>(() => createDefaultBusinessHours());
  const [hoursBaseline, setHoursBaseline] = useState<BusinessHoursValue>(() => createDefaultBusinessHours());
  const [hoursRecognized, setHoursRecognized] = useState(true);
  const [savedHoursRaw, setSavedHoursRaw] = useState('');
  const [hoursDirty, setHoursDirty] = useState(false);

  const {
    data: sectors = [],
    isLoading: sectorsLoading,
    error: sectorsError,
  } = useGetSectors();
  const {
    data: categories = [],
    isLoading: categoriesLoading,
    error: categoriesError,
  } = useGetCategoriesBySector(formData.sectorId || undefined);
  const {
    data: subcategories = [],
    isLoading: subcategoriesLoading,
    error: subcategoriesError,
  } = useGetSubCategoriesByCategory(formData.categoryId || undefined);

  useEffect(() => {
    if (!profileData) return;
    const nextFormData = {
      businessName: profileData.businessName || '',
      businessType: profileData.businessType || '',
      description: profileData.description || '',
      email: profileData.email || '',
      phone: profileData.phone || '',
      address: profileData.address || '',
      postcode: profileData.postcode || '',
      website: profileData.website || '',
      socialMedia: profileData.socialMedia || '',
      industry: profileData.sector?.name || profileData.industry || '',
      category: profileData.categoryRef?.name || profileData.category || '',
      subCategory: profileData.subCategoryRef?.name || profileData.subCategory || '',
      sectorId: profileData.sectorId || profileData.sector?.id || '',
      categoryId: profileData.categoryId || profileData.categoryRef?.id || '',
      subCategoryId: profileData.subCategoryId || profileData.subCategoryRef?.id || '',
      isOnGoogle: profileData.isOnGoogle || false,
      apiKey: profileData.apiKey || '',
      logoUrl: profileData.logoUrl || '',
      bannerUrl: profileData.bannerUrl || '',
    };
    setFormData(nextFormData);
    baselineRef.current = nextFormData;

    const parsedHours = parseBusinessHours(profileData.openingHours);
    setHours(parsedHours.value);
    setHoursBaseline(parsedHours.value);
    setHoursRecognized(parsedHours.recognized);
    setSavedHoursRaw(profileData.openingHours || '');
    setHoursDirty(false);
    setPostcodeTouched(false);
  }, [profileData]);

  // Legacy rows can store catalogue ids (e.g. "sec-retail") in the text
  // columns without the FK. Resolve those against the live catalogue so the
  // dropdowns and display always show the human-readable name.
  useEffect(() => {
    if (sectorsLoading || sectorsError || sectors.length === 0) return;
    const currentId = formData.sectorId;
    if (currentId && sectors.some((sector) => sector.id === currentId)) return;
    const match = findCatalogueMatch(sectors, currentId, formData.industry);
    const nextId = match?.id ?? '';
    if (nextId === currentId) return;
    setFormData((prev) => (prev.sectorId === nextId ? prev : { ...prev, sectorId: nextId }));
    if (baselineRef.current) {
      baselineRef.current = { ...baselineRef.current, sectorId: nextId };
    }
  }, [sectors, sectorsLoading, sectorsError, formData.sectorId, formData.industry]);

  useEffect(() => {
    if (!formData.sectorId) return;
    if (categoriesLoading || categoriesError || categories.length === 0) return;
    const currentId = formData.categoryId;
    if (currentId && categories.some((category) => category.id === currentId)) return;
    const match = findCatalogueMatch(categories, currentId, formData.category);
    const nextId = match?.id ?? '';
    if (nextId === currentId) return;
    setFormData((prev) => (prev.categoryId === nextId ? prev : { ...prev, categoryId: nextId }));
    if (baselineRef.current) {
      baselineRef.current = { ...baselineRef.current, categoryId: nextId };
    }
  }, [
    categories,
    categoriesLoading,
    categoriesError,
    formData.sectorId,
    formData.categoryId,
    formData.category,
  ]);

  useEffect(() => {
    if (!formData.categoryId) return;
    if (subcategoriesLoading || subcategoriesError || subcategories.length === 0) return;
    const currentId = formData.subCategoryId;
    if (currentId && subcategories.some((subcategory) => subcategory.id === currentId)) return;
    const match = findCatalogueMatch(subcategories, currentId, formData.subCategory);
    const nextId = match?.id ?? '';
    if (nextId === currentId) return;
    setFormData((prev) => (prev.subCategoryId === nextId ? prev : { ...prev, subCategoryId: nextId }));
    if (baselineRef.current) {
      baselineRef.current = { ...baselineRef.current, subCategoryId: nextId };
    }
  }, [
    subcategories,
    subcategoriesLoading,
    subcategoriesError,
    formData.categoryId,
    formData.subCategoryId,
    formData.subCategory,
  ]);

  // Local backend uploads are protected by Bearer auth, so resolve them through
  // the authenticated API client before rendering.
  const logoDisplayUrl = useAuthenticatedAssetUrl(formData.logoUrl);
  const bannerDisplayUrl = useAuthenticatedAssetUrl(formData.bannerUrl);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSectorChange = (sectorId: string) => {
    const sector = sectors.find((item) => item.id === sectorId);
    setFormData((prev) => ({
      ...prev,
      sectorId,
      industry: sector?.name || '',
      categoryId: '',
      category: '',
      subCategoryId: '',
      subCategory: '',
    }));
  };

  const handleCategoryChange = (categoryId: string) => {
    const category = categories.find((item) => item.id === categoryId);
    setFormData((prev) => ({
      ...prev,
      categoryId,
      category: category?.name || '',
      subCategoryId: '',
      subCategory: '',
    }));
  };

  const handleSubCategoryChange = (subCategoryId: string) => {
    const subCategory = subcategories.find((item) => item.id === subCategoryId);
    setFormData((prev) => ({
      ...prev,
      subCategoryId,
      subCategory: subCategory?.name || '',
    }));
  };

  const handlePostcodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // UK postcode characters only; normalised to upper case.
    const value = e.target.value
      .toUpperCase()
      .replace(/[^A-Z0-9 ]/g, '')
      .slice(0, 8);
    setFormData((prev) => ({ ...prev, postcode: value }));
  };

  const handlePostcodeBlur = () => {
    setPostcodeTouched(true);
    setFormData((prev) => {
      const value = prev.postcode.trim();
      if (!value || !isValidUkPostcode(value)) return prev;
      return { ...prev, postcode: normalizeUkPostcode(value) };
    });
  };

  const handleHoursChange = (next: BusinessHoursValue) => {
    setHours(next);
    setHoursRecognized(true);
    setHoursDirty(true);
  };

  const uploadBusinessImage = async (file: File, target: 'logo' | 'banner') => {
    setError(null);
    try {
      const res = await uploadLogoMutation.mutateAsync(file);
      const uploadedUrl = res.secure_url;
      if (target === 'logo') {
        setFormData(prev => ({ ...prev, logoUrl: uploadedUrl }));
        await updateProfile({ logoUrl: uploadedUrl });
        if (baselineRef.current) {
          baselineRef.current = { ...baselineRef.current, logoUrl: uploadedUrl };
        }
        setLogoSuccess(true);
        setTimeout(() => setLogoSuccess(false), 5000);
      } else {
        setFormData(prev => ({ ...prev, bannerUrl: uploadedUrl }));
        await updateProfile({ bannerUrl: uploadedUrl });
        if (baselineRef.current) {
          baselineRef.current = { ...baselineRef.current, bannerUrl: uploadedUrl };
        }
        setBannerSuccess(true);
        setTimeout(() => setBannerSuccess(false), 5000);
      }
    } catch (err: any) {
      setError(
        err.response?.data?.message ||
          (target === 'logo' ? 'Failed to upload logo.' : 'Failed to upload cover image.'),
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (bannerInputRef.current) bannerInputRef.current.value = '';
    }
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please select an image file (PNG, JPG, SVG, WebP)');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Image file size must be less than 5MB');
      return;
    }

    setError(null);
    setPendingFile(file);
    setCropTarget('logo');
    setCropSrc(URL.createObjectURL(file));
    setCropOpen(true);
    e.target.value = '';
  };

  const handleBannerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please select an image file (PNG, JPG, WebP)');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Image file size must be less than 5MB');
      return;
    }

    setError(null);
    setPendingFile(file);
    setCropTarget('banner');
    setCropSrc(URL.createObjectURL(file));
    setCropOpen(true);
    e.target.value = '';
  };

  const closeCrop = () => {
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCropSrc('');
    setPendingFile(null);
    setCropOpen(false);
  };

  const handleCancel = () => {
    if (baselineRef.current) setFormData(baselineRef.current);
    setHours(hoursBaseline);
    const parsed = parseBusinessHours(savedHoursRaw);
    setHoursRecognized(parsed.recognized);
    setHoursDirty(false);
    setPostcodeTouched(false);
    setError(null);
    setEditing(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);

    const baseline = baselineRef.current ?? formData;
    const payload: Record<string, string> = {};
    for (const key of EDITABLE_PROFILE_FIELDS) {
      if (formData[key] !== baseline[key]) {
        payload[key] = formData[key];
      }
    }

    if (formData.sectorId !== baseline.sectorId) {
      payload.sectorId = formData.sectorId;
      payload.industry = formData.sectorId ? formData.industry : '';
    }
    if (formData.categoryId !== baseline.categoryId) {
      payload.categoryId = formData.categoryId;
      payload.category = formData.categoryId ? formData.category : '';
    }
    if (formData.subCategoryId !== baseline.subCategoryId) {
      payload.subCategoryId = formData.subCategoryId;
      payload.subCategory = formData.subCategoryId ? formData.subCategory : '';
    }

    const serializedHours = serializeBusinessHours(hours);
    // If the profile has no saved opening hours yet, selecting the default
    // Standard Hours option produces the same value as the editor baseline.
    // Track explicit edits so the first save still persists the user's choice.
    if (
      hoursDirty ||
      !savedHoursRaw.trim() ||
      serializedHours !== serializeBusinessHours(hoursBaseline)
    ) {
      payload.openingHours = serializedHours;
    }

    // Only validate the postcode when the user actually changed it. Legacy
    // profiles with a non-UK postcode must still be able to edit other fields.
    if (payload.postcode !== undefined) {
      const normalisedPostcode = normalizeUkPostcode(payload.postcode.trim());
      const postcodeError = validatePostcode(normalisedPostcode, false);
      if (postcodeError) {
        setPostcodeTouched(true);
        setError(postcodeError);
        setSaving(false);
        return;
      }
      payload.postcode = normalisedPostcode;
    }

    try {
      if (Object.keys(payload).length > 0) {
        await updateProfile(payload);
        baselineRef.current = { ...formData };
        if (payload.openingHours !== undefined) {
          setHoursBaseline(hours);
          setSavedHoursRaw(serializedHours);
        }
        setHoursDirty(false);
        setPostcodeTouched(false);
      }
      setEditing(false);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to update business profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateKey = async () => {
    try {
      const res = await generateApiKey();
      setFormData(prev => ({ ...prev, apiKey: res.apiKey }));
    } catch (err: any) {
      alert('Failed to generate API Key');
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <div className="w-12 h-12 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-gray-500 font-semibold">Loading business profile...</p>
      </div>
    );
  }

  const selectedSector = sectors.find((sector) => sector.id === formData.sectorId);
  const selectedCategory = categories.find((category) => category.id === formData.categoryId);
  const selectedSubCategory = subcategories.find(
    (subcategory) => subcategory.id === formData.subCategoryId,
  );
  const industryLabel = selectedSector?.name || formData.industry || 'Not specified';
  const categoryLabel = selectedCategory?.name || formData.category || 'Not specified';
  const subCategoryLabel =
    selectedSubCategory?.name || formData.subCategory || 'Not specified';
  const displayHours = savedHoursRaw
    ? hoursRecognized
      ? serializeBusinessHours(hours)
      : savedHoursRaw
    : 'Not specified';
  const postcodeError =
    postcodeTouched && formData.postcode.trim() !== '' && !isValidUkPostcode(formData.postcode)
      ? 'Please enter a valid UK postcode (e.g. SW1A 1AA).'
      : null;
  const businessTypeOptions =
    formData.businessType &&
    !BUSINESS_TYPE_OPTIONS.some((option) => option.value === formData.businessType)
      ? [
          ...BUSINESS_TYPE_OPTIONS,
          { value: formData.businessType, label: formData.businessType },
        ]
      : BUSINESS_TYPE_OPTIONS;

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-3xl font-bold text-gray-900 mb-1">Business Profile</h2>
          <p className="text-gray-500">Your master business record — shared across all MCOM platforms.</p>
        </div>
        <div className="flex gap-3">
          {editing ? (
            <>
              <button disabled={saving} onClick={handleCancel} className="px-7 py-3 rounded-full border border-gray-200 hover:bg-gray-50 font-bold text-gray-600 transition-colors disabled:opacity-50">Cancel</button>
              <button disabled={saving} onClick={handleSave} className="px-7 py-3 rounded-full bg-orange-500 hover:bg-orange-600 text-white font-bold transition-colors shadow-md shadow-orange-500/20 disabled:opacity-50">
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </>
          ) : (
            <button onClick={() => setEditing(true)} className="flex items-center gap-2 px-7 py-3 rounded-full bg-orange-500 hover:bg-orange-600 text-white font-bold transition-colors shadow-md shadow-orange-500/20">
              <Edit2 className="w-4 h-4" /> Edit Profile
            </button>
          )}
        </div>
      </div>

      {logoSuccess && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-bold rounded-2xl flex items-center gap-2.5 animate-in fade-in">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
          <span>Official business logo updated and verified!</span>
        </div>
      )}

      {bannerSuccess && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-bold rounded-2xl flex items-center gap-2.5 animate-in fade-in">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
          <span>Cover image updated!</span>
        </div>
      )}

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 text-sm font-semibold rounded-2xl flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Profile Hero */}
      <div className="bg-white rounded-[2rem] border border-gray-200 shadow-sm p-5 md:p-10">
        {/* Cover banner (uploaded during onboarding as the "Cover Image") */}
        <div className="relative mb-8">
          <div className="relative w-full aspect-[16/6] rounded-2xl border-2 border-gray-100 bg-gray-50 overflow-hidden">
            {bannerDisplayUrl ? (
              <img
                src={bannerDisplayUrl}
                alt="Business cover"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-gray-400">
                <Camera className="w-6 h-6" />
                <span className="text-xs font-semibold">No cover image yet</span>
              </div>
            )}

            {uploadLogoMutation.isPending && (
              <div className="absolute inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center text-white">
                <Loader2 className="w-6 h-6 animate-spin text-orange-400" />
              </div>
            )}
          </div>

          <input
            type="file"
            ref={bannerInputRef}
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleBannerChange}
          />
          <button
            type="button"
            disabled={uploadLogoMutation.isPending}
            onClick={() => bannerInputRef.current?.click()}
            className="absolute bottom-3 right-3 flex items-center gap-1.5 px-3.5 py-2 bg-white/90 hover:bg-white text-gray-700 rounded-full shadow-md border border-gray-200 text-xs font-bold transition disabled:opacity-50"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{formData.bannerUrl ? 'Change Cover' : 'Upload Cover'}</span>
          </button>
        </div>

        <div className="flex flex-col md:flex-row items-start gap-8">
          {/* Logo container */}
          <div className="flex flex-col items-center flex-shrink-0">
            <div className="relative group">
              <div className="w-32 h-32 rounded-3xl border-2 border-gray-100 bg-gray-50 flex items-center justify-center shadow-xl overflow-hidden relative group-hover:border-orange-300 transition-all">
                {logoDisplayUrl ? (
                  <img
                    src={logoDisplayUrl}
                    alt={formData.businessName || 'Business Logo'}
                    className="w-full h-full object-contain p-2 bg-white"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-orange-500 to-orange-600 flex items-center justify-center text-white text-5xl font-black">
                    {formData.businessName ? formData.businessName.charAt(0).toUpperCase() : 'B'}
                  </div>
                )}

                {/* Uploading Overlay */}
                {uploadLogoMutation.isPending && (
                  <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex flex-col items-center justify-center gap-1.5 text-white">
                    <Loader2 className="w-6 h-6 animate-spin text-orange-400" />
                    <span className="text-[10px] font-bold">Uploading...</span>
                  </div>
                )}
              </div>

              {/* Hidden File Input */}
              <input
                type="file"
                ref={fileInputRef}
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={handleLogoChange}
              />

              {/* Camera Trigger Badge */}
              <button
                type="button"
                disabled={uploadLogoMutation.isPending}
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-2 -right-2 p-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-full shadow-lg border-2 border-white transition-transform hover:scale-110 active:scale-95 disabled:opacity-50 cursor-pointer flex items-center justify-center"
                title="Upload Business Logo"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Text Button */}
            <button
              type="button"
              disabled={uploadLogoMutation.isPending}
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 text-xs font-bold text-orange-600 hover:text-orange-700 flex items-center gap-1 transition-colors disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{uploadLogoMutation.isPending ? 'Uploading...' : formData.logoUrl ? 'Change Logo' : 'Upload Logo'}</span>
            </button>
          </div>

          <div className="flex-1 min-w-0">
            {editing ? (
              <div className="space-y-4">
                <div>
                  <FormLabel
                    htmlFor="profile-business-name"
                    tooltip="The public business name shown to customers across all MCOM platforms."
                  >
                    Business Name
                  </FormLabel>
                  <input
                    id="profile-business-name"
                    name="businessName"
                    value={formData.businessName}
                    onChange={handleChange}
                    placeholder="Enter your business name"
                    className="w-full text-3xl font-black bg-gray-50 border border-gray-200 rounded-2xl px-5 py-3 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-900"
                  />
                </div>
                <div>
                  <FormLabel
                    htmlFor="profile-business-type"
                    tooltip="What your business mainly offers — products, services, or both."
                  >
                    Business Type
                  </FormLabel>
                  <select
                    id="profile-business-type"
                    name="businessType"
                    value={formData.businessType}
                    onChange={handleChange}
                    className="w-full bg-gray-50 border border-gray-200 rounded-2xl px-5 py-3 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-700 font-semibold"
                  >
                    <option value="">Select business type</option>
                    {businessTypeOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <FormLabel
                    htmlFor="profile-description"
                    tooltip="A short description of your business shown on your public storefront."
                  >
                    Description
                  </FormLabel>
                  <textarea
                    id="profile-description"
                    name="description"
                    value={formData.description}
                    onChange={handleChange}
                    rows={3}
                    placeholder="Describe your business..."
                    className="w-full bg-gray-50 border border-gray-200 rounded-2xl px-5 py-3 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-600 text-sm resize-none"
                  />
                </div>
              </div>
            ) : (
              <>
                <h3 className="text-3xl font-black text-gray-900 mb-1">{formData.businessName || 'Business Name'}</h3>
                <p className="text-orange-500 font-bold text-base mb-4">{formatBusinessTypeLabel(formData.businessType)}</p>
                <p className="text-gray-500 text-sm leading-relaxed max-w-2xl">{formData.description || 'No description provided.'}</p>
              </>
            )}

            {/* Verification Badge */}
            <div className="flex flex-wrap gap-3 mt-6">
              <div className="flex items-center gap-2 bg-green-50 border border-green-200 text-green-700 px-4 py-2 rounded-full text-sm font-bold">
                <ShieldCheck className="w-4 h-4" /> Verified Business
              </div>
              {formData.isOnGoogle ? (
                <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 text-blue-600 px-4 py-2 rounded-full text-sm font-bold">
                  <Globe className="w-4 h-4" /> Google Business Linked
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowGoogleVerify(true)}
                  className="flex items-center gap-2 bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 px-4 py-2 rounded-full text-sm font-bold transition-colors"
                >
                  <Globe className="w-4 h-4" /> Verify with Google Business Profile
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Business Information */}
        <div className="bg-white rounded-[2rem] border border-gray-200 shadow-sm p-5 md:p-8">
          <h3 className="text-lg font-bold text-gray-900 mb-6 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-orange-500" /> Business Information
          </h3>
          <div className="space-y-5">
            {/* Industry */}
            <div>
              <FormLabel
                htmlFor="profile-industry"
                tooltip="The broad industry your business belongs to. Used for discovery, insights and recommendations."
              >
                Industry
              </FormLabel>
              {editing ? (
                <select
                  id="profile-industry"
                  value={formData.sectorId}
                  onChange={(event) => handleSectorChange(event.target.value)}
                  disabled={sectorsLoading || !!sectorsError || sectors.length === 0}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-900 font-semibold text-sm disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed"
                >
                  <option value="">
                    {sectorsLoading
                      ? 'Loading industries…'
                      : sectorsError
                        ? 'Industries unavailable'
                        : sectors.length
                          ? 'Select an industry'
                          : 'No industries available'}
                  </option>
                  {formData.sectorId &&
                    !sectors.some((sector) => sector.id === formData.sectorId) && (
                      <option value={formData.sectorId}>
                        {formData.industry || formData.sectorId}
                      </option>
                    )}
                  {sectors.map((sector) => (
                    <option key={sector.id} value={sector.id}>
                      {sector.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex items-center gap-3">
                  <Building2 className="w-4 h-4 text-gray-300 flex-shrink-0" />
                  <span className="text-gray-800 font-semibold text-sm">{industryLabel}</span>
                </div>
              )}
            </div>

            {/* Category */}
            <div>
              <FormLabel
                htmlFor="profile-category"
                tooltip="The specific group within your industry. Used to match your business with customers and opportunities."
              >
                Category
              </FormLabel>
              {editing ? (
                <select
                  id="profile-category"
                  value={formData.categoryId}
                  onChange={(event) => handleCategoryChange(event.target.value)}
                  disabled={
                    !formData.sectorId ||
                    categoriesLoading ||
                    !!categoriesError ||
                    categories.length === 0
                  }
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-900 font-semibold text-sm disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed"
                >
                  <option value="">
                    {!formData.sectorId
                      ? 'Select an industry first'
                      : categoriesLoading
                        ? 'Loading categories…'
                        : categoriesError
                          ? 'Categories unavailable'
                          : categories.length
                            ? 'Select a category'
                            : 'No categories for this industry'}
                  </option>
                  {formData.categoryId &&
                    !categories.some((category) => category.id === formData.categoryId) && (
                      <option value={formData.categoryId}>
                        {formData.category || formData.categoryId}
                      </option>
                    )}
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex items-center gap-3">
                  <Building2 className="w-4 h-4 text-gray-300 flex-shrink-0" />
                  <span className="text-gray-800 font-semibold text-sm">{categoryLabel}</span>
                </div>
              )}
            </div>

            {/* Sub Category */}
            <div>
              <FormLabel
                htmlFor="profile-subcategory"
                tooltip="The exact type of business you run. Helps refine search results and recommendations."
              >
                Sub Category
              </FormLabel>
              {editing ? (
                <select
                  id="profile-subcategory"
                  value={formData.subCategoryId}
                  onChange={(event) => handleSubCategoryChange(event.target.value)}
                  disabled={
                    !formData.categoryId ||
                    subcategoriesLoading ||
                    !!subcategoriesError ||
                    subcategories.length === 0
                  }
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-900 font-semibold text-sm disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed"
                >
                  <option value="">
                    {!formData.categoryId
                      ? 'Select a category first'
                      : subcategoriesLoading
                        ? 'Loading sub categories…'
                        : subcategoriesError
                          ? 'Sub categories unavailable'
                          : subcategories.length
                            ? 'Select a sub category'
                            : 'No sub categories for this category'}
                  </option>
                  {formData.subCategoryId &&
                    !subcategories.some(
                      (subcategory) => subcategory.id === formData.subCategoryId,
                    ) && (
                      <option value={formData.subCategoryId}>
                        {formData.subCategory || formData.subCategoryId}
                      </option>
                    )}
                  {subcategories.map((subcategory) => (
                    <option key={subcategory.id} value={subcategory.id}>
                      {subcategory.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex items-center gap-3">
                  <Building2 className="w-4 h-4 text-gray-300 flex-shrink-0" />
                  <span className="text-gray-800 font-semibold text-sm">
                    {subCategoryLabel}
                  </span>
                </div>
              )}
            </div>

            {(sectorsError || categoriesError || subcategoriesError) && editing && (
              <p className="text-xs font-medium text-red-600">
                Could not load the full category catalog. Check your connection and try again.
              </p>
            )}

            {/* Country — fixed to the United Kingdom */}
            <div>
              <FormLabel
                htmlFor="profile-country"
                tooltip="Businesses on Central Hub are limited to the United Kingdom. Country cannot be changed."
              >
                Country
              </FormLabel>
              {editing ? (
                <>
                  <select
                    id="profile-country"
                    value={UK_COUNTRY}
                    disabled
                    aria-label="Country (fixed to United Kingdom)"
                    className="w-full bg-gray-100 border border-gray-200 rounded-xl px-4 py-3 text-gray-500 font-semibold text-sm cursor-not-allowed appearance-none"
                  >
                    <option value={UK_COUNTRY}>{UK_COUNTRY}</option>
                  </select>
                  <p className="mt-1.5 text-[11px] text-gray-400">
                    Fixed to the United Kingdom.
                  </p>
                </>
              ) : (
                <div className="flex items-center gap-3">
                  <Globe className="w-4 h-4 text-gray-300 flex-shrink-0" />
                  <span className="text-gray-800 font-semibold text-sm">{UK_COUNTRY}</span>
                </div>
              )}
            </div>

            {/* Business Hours */}
            <div>
              <FormLabel
                htmlFor="profile-hours"
                tooltip="Set the days and times your business is open. Customers see these hours across all MCOM platforms."
              >
                Business Hours
              </FormLabel>
              {editing ? (
                <div id="profile-hours">
                  <BusinessHoursEditor
                    value={hours}
                    onChange={handleHoursChange}
                    unparsedRaw={!hoursRecognized ? savedHoursRaw : null}
                  />
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <Clock className="w-4 h-4 text-gray-300 flex-shrink-0 mt-0.5" />
                  <span className="text-gray-800 font-semibold text-sm break-words">
                    {displayHours}
                  </span>
                </div>
              )}
            </div>

            {/* Address + UK postcode (used for affiliate matching / distance) */}
            <div>
              <FormLabel
                htmlFor="profile-address"
                tooltip="The street address or area where your business operates."
              >
                Business Address
              </FormLabel>
              {editing ? (
                <input
                  id="profile-address"
                  name="address"
                  value={formData.address}
                  onChange={handleChange}
                  placeholder="Street, area, city"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-900 font-semibold text-sm"
                />
              ) : (
                <div className="flex items-center gap-3">
                  <MapPin className="w-4 h-4 text-gray-300 flex-shrink-0" />
                  <span className="text-gray-800 font-semibold text-sm">
                    {formData.address || 'Not specified'}
                  </span>
                </div>
              )}
            </div>
            <div>
              <FormLabel
                htmlFor="profile-postcode"
                tooltip="Enter a valid UK postcode (e.g. SW1A 1AA). Used to match you with nearby agents, consultants and account managers."
              >
                Postcode <span className="normal-case text-orange-500">(UK only)</span>
              </FormLabel>
              {editing ? (
                <>
                  <input
                    id="profile-postcode"
                    name="postcode"
                    value={formData.postcode}
                    onChange={handlePostcodeChange}
                    onBlur={handlePostcodeBlur}
                    placeholder="e.g. SW1A 1AA"
                    maxLength={8}
                    autoComplete="postal-code"
                    aria-invalid={Boolean(postcodeError)}
                    className={`w-full bg-gray-50 border rounded-xl px-4 py-3 focus:outline-none focus:ring-2 text-gray-900 font-semibold text-sm uppercase ${
                      postcodeError
                        ? 'border-red-300 focus:ring-red-300'
                        : 'border-gray-200 focus:ring-orange-500'
                    }`}
                  />
                  {postcodeError && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">
                      {postcodeError}
                    </p>
                  )}
                </>
              ) : (
                <div className="flex items-center gap-3">
                  <MapPin className="w-4 h-4 text-gray-300 flex-shrink-0" />
                  <span className="text-gray-800 font-semibold text-sm">
                    {formData.postcode || 'Not specified'}
                  </span>
                </div>
              )}
              <p className="mt-1.5 text-[11px] text-gray-400">
                Used to match you with nearby agents, consultants and account managers.
              </p>
            </div>
          </div>
        </div>

        {/* Contact & API Details */}
        <div className="bg-white rounded-[2rem] border border-gray-200 shadow-sm p-5 md:p-8">
          <h3 className="text-lg font-bold text-gray-900 mb-6 flex items-center gap-2">
            <Phone className="w-5 h-5 text-orange-500" /> Contact Details
          </h3>
          <div className="space-y-5">
            {[
              {
                label: 'Email Address',
                name: 'email',
                icon: Mail,
                tooltip: 'The primary email address on your business account. Contact support to change it.',
              },
              {
                label: 'Phone Number',
                name: 'phone',
                icon: Phone,
                tooltip: 'The public phone number customers can use to reach your business.',
              },
              {
                label: 'Website',
                name: 'website',
                icon: Link2,
                tooltip: 'Your business website URL, if you have one.',
              },
            ].map(field => {
              const Icon = field.icon;
              const isEmail = field.name === 'email';
              return (
                <div key={field.name}>
                  <FormLabel htmlFor={`profile-${field.name}`} tooltip={field.tooltip}>
                    {field.label}
                  </FormLabel>
                  {editing ? (
                    <input
                      id={`profile-${field.name}`}
                      name={field.name}
                      value={(formData as any)[field.name]}
                      onChange={handleChange}
                      disabled={isEmail}
                      readOnly={isEmail}
                      className={`w-full border rounded-xl px-4 py-3 focus:outline-none focus:ring-2 text-gray-900 font-semibold text-sm ${
                        isEmail
                          ? 'bg-gray-100 border-gray-200 text-gray-500 cursor-not-allowed focus:ring-0'
                          : 'bg-gray-50 border-gray-200 focus:ring-orange-500'
                      }`}
                    />
                  ) : (
                    <div className="flex items-center gap-3">
                      <Icon className="w-4 h-4 text-gray-300 flex-shrink-0" />
                      <span className="text-gray-800 font-semibold text-sm">{(formData as any)[field.name] || 'Not specified'}</span>
                      {field.name === 'website' && formData.website && <ExternalLink className="w-3 h-3 text-orange-400" />}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* API Key Integration */}
          <h3 className="text-lg font-bold text-gray-900 mt-8 mb-4 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-orange-500" /> Platform Integration API Key
          </h3>
          <p className="text-xs text-gray-500 mb-4">Use this key to securely link other MCOM platforms (Rewards, Mall) to this storefront.</p>
          <div className="space-y-3">
            {formData.apiKey ? (
              <div className="flex items-center gap-2">
                <input readOnly value={formData.apiKey} className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 font-mono text-xs text-gray-700" />
                <button onClick={handleGenerateKey} className="px-4 py-2.5 bg-orange-100 hover:bg-orange-200 text-orange-600 rounded-xl font-semibold text-xs transition">Rotate Key</button>
              </div>
            ) : (
              <button onClick={handleGenerateKey} className="px-6 py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl font-semibold text-xs transition shadow-md shadow-orange-500/10">
                Generate API Key
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Referral Link */}
      <ReferralLinkCard
        referralLink={referralInfo?.referralLink}
        referralCode={referralInfo?.referralCode}
        isLoading={referralLoading}
      />

      <GoogleBusinessVerifyModal
        open={showGoogleVerify}
        onClose={() => setShowGoogleVerify(false)}
        onVerified={() => {
          void refetchProfile();
        }}
        defaultName={formData.businessName || ''}
        defaultPostcode={formData.postcode || ''}
        defaultPhone={formData.phone || ''}
        defaultAddress={formData.address || ''}
        businessType={formData.businessType || undefined}
        sectorId={formData.sectorId || undefined}
        categoryId={formData.categoryId || undefined}
        subCategoryId={formData.subCategoryId || undefined}
      />

      <ImageCropModal
        open={cropOpen}
        imageSrc={cropSrc}
        aspect={cropTarget === 'logo' ? 1 : 16 / 6}
        title={cropTarget === 'logo' ? 'Crop business logo' : 'Crop cover image'}
        onCancel={closeCrop}
        onSkip={() => {
          const file = pendingFile;
          const target = cropTarget;
          closeCrop();
          if (file) uploadBusinessImage(file, target);
        }}
        onApply={(dataUrl) => {
          const file = dataUrlToFile(dataUrl);
          const target = cropTarget;
          closeCrop();
          uploadBusinessImage(file, target);
        }}
      />
    </div>
  );
}

import { useEffect, useState } from 'react';
import { apiClient } from '../services/api';

/**
 * Resolves an uploaded asset URL for use in an <img> tag.
 *
 * Local backend uploads (/uploads/...) are protected by Bearer auth. An <img>
 * request cannot attach the token from localStorage, so fetch local /uploads
 * assets through the authenticated API client and return an object URL.
 * External URLs are returned as-is.
 */
export function useAuthenticatedAssetUrl(url?: string | null): string {
  const [displayUrl, setDisplayUrl] = useState('');

  useEffect(() => {
    if (!url) {
      setDisplayUrl('');
      return;
    }

    let objectUrl: string | null = null;
    let cancelled = false;

    if (!/\/uploads\//.test(url)) {
      setDisplayUrl(url);
      return;
    }

    setDisplayUrl('');
    apiClient
      .get(url, { responseType: 'blob' })
      .then(({ data }) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(data);
        setDisplayUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setDisplayUrl('');
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);

  return displayUrl;
}

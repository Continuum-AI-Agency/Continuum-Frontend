import { describe, expect, it } from 'bun:test';
import { integrationTabKey, mapIntegrationTypeToPlatformKey } from './platform';

describe('mapIntegrationTypeToPlatformKey', () => {
  it('maps the backend ads_customer write-side type to googleAds', () => {
    // The OAuth enrichment persists Google Ads accounts as `ads_customer`; the
    // brand-side reader must bucket that under googleAds, not drop it.
    expect(mapIntegrationTypeToPlatformKey('ads_customer')).toBe('googleAds');
  });

  it('still maps the google_ad_account family to googleAds', () => {
    expect(mapIntegrationTypeToPlatformKey('google_ad_account')).toBe('googleAds');
    expect(mapIntegrationTypeToPlatformKey('google_ads_customer')).toBe('googleAds');
  });

  it('buckets a LinkedIn personal profile under linkedin, beside its Pages', () => {
    expect(mapIntegrationTypeToPlatformKey('linkedin_member')).toBe('linkedin');
  });

  it('is case/whitespace tolerant', () => {
    expect(mapIntegrationTypeToPlatformKey('  ADS_CUSTOMER ')).toBe('googleAds');
  });

  it('returns null for unknown or empty types', () => {
    expect(mapIntegrationTypeToPlatformKey('not_a_type')).toBeNull();
    expect(mapIntegrationTypeToPlatformKey(null)).toBeNull();
    expect(mapIntegrationTypeToPlatformKey(undefined)).toBeNull();
  });
});

// An ad account comes from the LinkedIn Ads connect and cannot publish; filing it under
// LinkedIn made an Ads-only connection look like a publishable LinkedIn.
describe('integrationTabKey', () => {
  it('files a LinkedIn ad account under LinkedIn Ads', () => {
    expect(integrationTabKey('linkedin', 'linkedin_ad_account')).toBe('linkedinAds');
    expect(integrationTabKey('linkedin', ' LINKEDIN_AD_ACCOUNT ')).toBe('linkedinAds');
  });

  it('keeps Company Pages and member profiles under LinkedIn', () => {
    expect(integrationTabKey('linkedin', 'linkedin_organization')).toBe('linkedin');
    expect(integrationTabKey('linkedin', 'linkedin_member')).toBe('linkedin');
    expect(integrationTabKey('linkedin', null)).toBe('linkedin');
  });

  it('leaves every other platform where it is', () => {
    expect(integrationTabKey('facebook', 'meta_ad_account')).toBe('facebook');
    expect(integrationTabKey('googleAds', 'ads_customer')).toBe('googleAds');
  });
});

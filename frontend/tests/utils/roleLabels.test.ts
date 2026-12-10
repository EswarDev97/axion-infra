/**
 * Role label helper unit tests.
 */

import { describe, it, expect } from 'vitest';
import { formatRoleLabel } from '@/components/employees/roleLabels';

describe('formatRoleLabel', () => {
  it('shows MANAGER as Wings Manager', () => {
    expect(formatRoleLabel('MANAGER')).toBe('Wings Manager');
  });

  it('replaces underscores with spaces for other roles', () => {
    expect(formatRoleLabel('HR_ADMIN')).toBe('HR ADMIN');
  });
});

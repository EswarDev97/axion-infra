/**
 * MindFlow - Client (Insurer/Client) Service
 * CRUD for the Insurer / Client master table.
 */

import { get, post, put, del } from '@/services/api/client';

const BASE = '/complaints/clients';

export type ClientType = 'CLIENT' | 'FINANCER';

export interface Client {
  id: string;
  name: string;
  code: string;
  type: ClientType;
  contactPerson?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  isActive: boolean;
  defaultTaxType?: string | null;
  defaultTaxRate?: number | null;
  // Commercials: decimal strings from the API, null when not set.
  twoWheelerRate?: string | null;
  fourWheelerRate?: string | null;
  commercialRate?: string | null;
  convRate?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientCreateRequest {
  name: string;
  code: string;
  type?: ClientType;
  contactPerson?: string;
  email?: string;
  phone?: string;
  address?: string;
  isActive?: boolean;
  defaultTaxType?: string;
  defaultTaxRate?: number;
  twoWheelerRate?: string | null;
  fourWheelerRate?: string | null;
  commercialRate?: string | null;
  convRate?: string | null;
}

export interface ClientUpdateRequest {
  name?: string;
  code?: string;
  type?: ClientType;
  contactPerson?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  isActive?: boolean;
  defaultTaxType?: string | null;
  defaultTaxRate?: number | null;
  twoWheelerRate?: string | null;
  fourWheelerRate?: string | null;
  commercialRate?: string | null;
  convRate?: string | null;
}

export interface ClientListResponse {
  items: Client[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export const clientService = {
  async list(params?: { page?: number; limit?: number; isActive?: boolean; search?: string; type?: ClientType }): Promise<ClientListResponse> {
    return get<ClientListResponse>(BASE, params);
  },

  async getById(id: string): Promise<Client> {
    return get<Client>(`${BASE}/${id}`);
  },

  async create(data: ClientCreateRequest): Promise<Client> {
    return post<Client>(BASE, data);
  },

  async update(id: string, data: ClientUpdateRequest): Promise<Client> {
    return put<Client>(`${BASE}/${id}`, data);
  },

  async delete(id: string): Promise<void> {
    return del<void>(`${BASE}/${id}`);
  },
};

import { apiClient, type ApiSuccessEnvelope } from "@/lib/api-client";

export type HealthResponse = {
  status: string;
  application: string;
  timestamp: string;
};

export async function getApiHealth(): Promise<HealthResponse> {
  const response = await apiClient.get<ApiSuccessEnvelope<HealthResponse>>(
    "/api/v1/health",
  );

  if (!response.data.data) {
    throw new Error("Unexpected health check response from server");
  }

  return response.data.data;
}

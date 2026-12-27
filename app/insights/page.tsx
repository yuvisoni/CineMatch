import type { Metadata } from "next";
import { InsightsClient } from "@/components/insights/InsightsClient";
import { getHealthStatus, getInsightsData } from "@/lib/ml";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Model Insights",
  description:
    "Architecture details, offline evaluation metrics (RMSE, MAE, Precision@10, Recall@10, NDCG@10), and MovieLens analytics.",
};

export default function InsightsPage() {
  const initialData = getInsightsData();
  const health = getHealthStatus();

  return (
    <InsightsClient
      initialData={initialData}
      modelDimensions={{
        tfidfFeatures: health.modelDimensions.tfidfMaxFeatures,
        svdFactors: health.modelDimensions.svdFactors,
      }}
    />
  );
}

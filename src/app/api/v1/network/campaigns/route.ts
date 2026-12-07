import { NextRequest, NextResponse } from "next/server";
import { apiSuccess, apiError, handleCors, corsHeaders } from "@/lib/api/helpers";
import {
  authenticateNetworkWriteKeyOnly,
  networkWriteKeyOnlyConfigured,
} from "@/lib/network-auth";
import { createNetworkCampaign } from "@/lib/network-campaign";

export async function OPTIONS() {
  return handleCors();
}

export async function GET() {
  return apiError("Method not allowed", 405);
}

export async function PUT() {
  return apiError("Method not allowed", 405);
}

export async function DELETE() {
  return apiError("Method not allowed", 405);
}

/**
 * POST /api/v1/network/campaigns
 *
 * Create (or return) the primary referral campaign for a VNOC network brand.
 * Auth: NETWORK_WRITE_KEY only (not NETWORK_READ_KEY).
 *
 * Body: { domain, brand, offer, reward? }
 */
export async function POST(req: NextRequest) {
  try {
    if (!networkWriteKeyOnlyConfigured()) {
      return apiError("Network campaign API is not configured", 401);
    }
    if (!authenticateNetworkWriteKeyOnly(req.headers.get("x-api-key"))) {
      return apiError("Invalid or missing network key", 401);
    }

    let body: {
      domain?: string;
      brand?: string;
      offer?: string;
      reward?: string;
    };
    try {
      body = await req.json();
    } catch {
      return apiError("Invalid JSON body", 400);
    }

    const result = await createNetworkCampaign({
      domain: body.domain || "",
      brand: body.brand || "",
      offer: body.offer || "",
      reward: body.reward,
    });

    if (!result.ok) {
      if ("found" in result && result.found === false) {
        return NextResponse.json(
          { found: false, reason: result.reason },
          { status: 404, headers: corsHeaders() },
        );
      }
      if (result.reason === "validation") {
        return apiError(result.error, 400);
      }
      return apiError("Bad request", 400);
    }

    return apiSuccess(
      {
        ok: true,
        created: result.created,
        domain: result.domain,
        brand: result.brand,
        campaign_id: result.campaign_id,
        referral_link_format: result.referral_link_format,
      },
      result.created ? 201 : 200,
    );
  } catch (error) {
    console.error("[v1.network.campaigns] failed:", error);
    return apiError("Internal server error", 500);
  }
}

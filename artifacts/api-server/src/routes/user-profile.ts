import { eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { applicationCompaniesTable, db } from "@workspace/db";
import { GetUserProfileResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/user-profile", async (req, res): Promise<void> => {
  const user = req.applicationUser;
  if (!user) {
    res.status(401).json({ error: "Anmeldung erforderlich." });
    return;
  }

  if (!user.companyId) {
    res.status(403).json({
      error: "Ihr Konto ist noch keinem Unternehmen zugeordnet. Die Absender-BPN steht erst nach der Unternehmenszuordnung zur Verfügung.",
      code: "COMPANY_ASSIGNMENT_REQUIRED",
    });
    return;
  }

  if (user.companyBpn) {
    res.json(GetUserProfileResponse.parse({ senderBpn: user.companyBpn }));
    return;
  }

  const [company] = await db
    .select()
    .from(applicationCompaniesTable)
    .where(eq(applicationCompaniesTable.id, user.companyId));

  if (!company) {
    res.status(403).json({
      error: "Das zugeordnete Unternehmen wurde nicht gefunden.",
      code: "COMPANY_ASSIGNMENT_REQUIRED",
    });
    return;
  }

  res.json(GetUserProfileResponse.parse({ senderBpn: company.bpn }));
});

export default router;

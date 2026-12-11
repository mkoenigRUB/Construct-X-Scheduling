import { randomInt } from "node:crypto";
import { eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { applicationUserBpnTable, db } from "@workspace/db";
import { GetUserProfileResponse } from "@workspace/api-zod";

const router: IRouter = Router();
const bpnCharacters = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function generateSenderBpn(): string {
  let suffix = "";
  for (let index = 0; index < 12; index += 1) {
    suffix += bpnCharacters[randomInt(bpnCharacters.length)];
  }
  return `BPNL${suffix}`;
}

router.get("/user-profile", async (req, res): Promise<void> => {
  const user = req.applicationUser;
  if (!user) {
    res.status(401).json({ error: "Anmeldung erforderlich." });
    return;
  }
  const [existingProfile] = await db
    .select()
    .from(applicationUserBpnTable)
    .where(eq(applicationUserBpnTable.userId, user.id));

  if (existingProfile) {
    res.json(GetUserProfileResponse.parse({ senderBpn: existingProfile.senderBpn }));
    return;
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const [createdProfile] = await db
      .insert(applicationUserBpnTable)
      .values({ userId: user.id, senderBpn: generateSenderBpn() })
      .onConflictDoNothing()
      .returning();
    if (createdProfile) {
      res.json(GetUserProfileResponse.parse({ senderBpn: createdProfile.senderBpn }));
      return;
    }
    const [concurrentProfile] = await db
      .select()
      .from(applicationUserBpnTable)
      .where(eq(applicationUserBpnTable.userId, user.id));
    if (concurrentProfile) {
      res.json(GetUserProfileResponse.parse({ senderBpn: concurrentProfile.senderBpn }));
      return;
    }
  }
  res.status(500).json({ error: "Das Benutzerprofil konnte nicht geladen werden." });
});

export default router;

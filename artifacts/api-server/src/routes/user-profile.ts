import { randomInt } from "node:crypto";
import { eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { db, applicationUserProfileTable } from "@workspace/db";
import { GetUserProfileResponse } from "@workspace/api-zod";

const router: IRouter = Router();
const profileId = "default";
const bpnCharacters = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function generateSenderBpn(): string {
  let suffix = "";
  for (let index = 0; index < 12; index += 1) {
    suffix += bpnCharacters[randomInt(bpnCharacters.length)];
  }
  return `BPNL${suffix}`;
}

router.get("/user-profile", async (_req, res): Promise<void> => {
  const [existingProfile] = await db
    .select()
    .from(applicationUserProfileTable)
    .where(eq(applicationUserProfileTable.id, profileId));

  if (existingProfile) {
    res.json(GetUserProfileResponse.parse({ senderBpn: existingProfile.senderBpn }));
    return;
  }

  const [createdProfile] = await db
    .insert(applicationUserProfileTable)
    .values({ id: profileId, senderBpn: generateSenderBpn() })
    .onConflictDoNothing()
    .returning();

  if (createdProfile) {
    res.json(GetUserProfileResponse.parse({ senderBpn: createdProfile.senderBpn }));
    return;
  }

  const [concurrentProfile] = await db
    .select()
    .from(applicationUserProfileTable)
    .where(eq(applicationUserProfileTable.id, profileId));

  if (!concurrentProfile) {
    res.status(500).json({ error: "Das Benutzerprofil konnte nicht geladen werden." });
    return;
  }
  res.json(GetUserProfileResponse.parse({ senderBpn: concurrentProfile.senderBpn }));
});

export default router;

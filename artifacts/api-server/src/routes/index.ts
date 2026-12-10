import { Router, type IRouter } from "express";
import healthRouter from "./health";
import projectsRouter from "./projects";
import constructXIdentifiersRouter from "./construct-x-identifiers";
import userProfileRouter from "./user-profile";

const router: IRouter = Router();

router.use(healthRouter);
router.use(projectsRouter);
router.use(constructXIdentifiersRouter);
router.use(userProfileRouter);

export default router;

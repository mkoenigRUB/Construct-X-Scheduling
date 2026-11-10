import { Router, type IRouter } from "express";
import healthRouter from "./health";
import projectsRouter from "./projects";
import constructXIdentifiersRouter from "./construct-x-identifiers";

const router: IRouter = Router();

router.use(healthRouter);
router.use(projectsRouter);
router.use(constructXIdentifiersRouter);

export default router;

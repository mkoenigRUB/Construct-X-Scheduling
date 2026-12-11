import { Router, type IRouter } from "express";
import healthRouter from "./health";
import projectsRouter from "./projects";
import constructXIdentifiersRouter from "./construct-x-identifiers";
import userProfileRouter from "./user-profile";
import usersRouter from "./users";
import { requireApplicationUser } from "../middlewares/application-auth";

const router: IRouter = Router();

router.use(healthRouter);
router.use(requireApplicationUser);
router.use(projectsRouter);
router.use(constructXIdentifiersRouter);
router.use(userProfileRouter);
router.use(usersRouter);

export default router;

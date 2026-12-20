import { Router } from "express";
import {
  subscribeToChannel,
  unsubscribeFromChannel,
  getSubscriptionStatus,
  getUserChannelSubscribers,
  getSubscribedChannels,
} from "../controllers/subscription.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router
  .route("/c/:channelId")
  .get(getUserChannelSubscribers)
  .post(subscribeToChannel)
  .delete(unsubscribeFromChannel);

router.route("/c/:channelId/status").get(getSubscriptionStatus);
router.route("/u/:subscriberId").get(getSubscribedChannels);

export default router;

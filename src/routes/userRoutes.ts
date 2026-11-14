import { Router, Response, NextFunction } from 'express';
import { userManagementService } from '../services/userManagementService';
import { updateUserStatusSchema, updateUserRoleSchema, createUserAdminSchema } from '../schemas';
import { authenticateAdmin } from '../middlewares/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

router.use(authenticateAdmin);

// GET /api/v1/admin/users
router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const role = req.query.role as string | undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : undefined;

    const users = await userManagementService.getUsers({ role, limit, skip });
    res.status(200).json({
      success: true,
      message: 'Users list retrieved successfully',
      total: users.length,
      data: users,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/admin/users (Direct admin provisioning)
router.post('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const validated = createUserAdminSchema.parse(req.body);
    const user = await userManagementService.createUser(validated, req.admin?.email);
    res.status(201).json({
      success: true,
      message: 'User provisioned successfully',
      data: user,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/users/stats (User demographic breakdown & growth)
router.get('/stats', async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const stats = await userManagementService.getUserStats();
    res.status(200).json({
      success: true,
      message: 'User statistics retrieved successfully',
      data: stats,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/admin/users/:user_id (Retrieve specific user details)
router.get('/:user_id', async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await userManagementService.getUserById(req.params.user_id);
    res.status(200).json({
      success: true,
      message: 'User details retrieved successfully',
      data: user,
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/v1/admin/users/:user_id/status
router.patch(
  '/:user_id/status',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = updateUserStatusSchema.parse(req.body);
      const user = await userManagementService.updateUserStatus(
        req.params.user_id,
        validated.is_active,
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: `User status successfully updated to ${validated.is_active ? 'active' : 'inactive'}`,
        data: user,
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/admin/users/:user_id/role
router.patch(
  '/:user_id/role',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validated = updateUserRoleSchema.parse(req.body);
      const user = await userManagementService.updateUserRole(
        req.params.user_id,
        validated.role,
        req.admin?.email
      );
      res.status(200).json({
        success: true,
        message: `User role successfully updated to ${validated.role}`,
        data: user,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/v1/admin/users/:user_id
router.delete(
  '/:user_id',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      await userManagementService.deleteUser(req.params.user_id, req.admin?.email);
      res.status(200).json({
        success: true,
        message: 'User permanently deleted',
        data: null,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;

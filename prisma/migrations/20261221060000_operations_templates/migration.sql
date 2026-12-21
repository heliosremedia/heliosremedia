CREATE TABLE "OperationsTemplates" (
  "workspaceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "channel" TEXT NOT NULL CHECK ("channel" IN ('Email','Text')),
  "templates" JSONB NOT NULL CHECK (jsonb_typeof("templates") = 'array'),
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("workspaceId","userId","channel")
);

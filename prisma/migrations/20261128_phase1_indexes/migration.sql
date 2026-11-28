-- CreateIndex
CREATE INDEX "Program_universityId_idx" ON "Program"("universityId");

-- CreateIndex
CREATE INDEX "Program_degreeLevel_idx" ON "Program"("degreeLevel");

-- CreateIndex
CREATE INDEX "Program_tuitionMYR_idx" ON "Program"("tuitionMYR");

-- CreateIndex
CREATE INDEX "SemesterSchedule_programId_idx" ON "SemesterSchedule"("programId");

-- CreateIndex
CREATE INDEX "StudentCase_status_idx" ON "StudentCase"("status");

-- CreateIndex
CREATE INDEX "StudentCase_branch_idx" ON "StudentCase"("branch");

-- CreateIndex
CREATE INDEX "StudentCase_counselorId_idx" ON "StudentCase"("counselorId");

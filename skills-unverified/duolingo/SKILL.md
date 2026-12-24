---
name: duolingo
description: Navigate the Duolingo Android Chess course, read lesson progress, and understand chess lesson instructions.
keywords:
  - duolingo
  - chess
  - course
  - lessons
  - progress
platform: android
app_package: com.duolingo
author: GtaV121VatG
---

# Duolingo Chess

## Read Chess course progress

1. Open Duolingo and navigate to the Chess course.
2. Identify the course using the accessibility label `Learning Chess`.
3. Read the current section and unit using the displayed course information.
4. Identify available and completed lessons from the course path.
5. Report the visible course progress without changing it.

Useful interface identifiers include:

- `com.duolingo:id/menuLanguage` - course selection.
- `com.duolingo:id/sectionUnitText` - section and unit heading.
- `com.duolingo:id/teachingObjectiveText` - unit objective.
- `com.duolingo:id/titleText` - lesson title.
- `com.duolingo:id/tabLearn` - Learn tab.

## Chess lesson interface

The tested course included `Move your pieces` and `Move your king`.

The lesson screen exposed:

- `com.duolingo:id/challenge_chess_puzzle` - chess puzzle container.
- `com.duolingo:id/board` - chessboard.
- `com.duolingo:id/challengeInstruction` - puzzle instruction.
- `com.duolingo:id/submitButton` - Continue button.

The chessboard appeared as one element in the extracted Android UI hierarchy. Individual squares and pieces were not exposed as readable elements.

**Important:** If the board position, pieces, or legal moves cannot be reliably interpreted, stop. Do not guess or make a chess move.

## Incorrect-move feedback

The tested warning displayed `You'll run out of moves` with a `GOT IT` button.

- Warning container: `com.duolingo:id/composeBottomContainer`
- Warning button: `com.duolingo:id/continueButtonRedStub`

## Progress-check restrictions

Keep progress checks read-only. Do not start a lesson, make moves, claim XP, collect rewards, or accept a streak commitment when the task is only to check progress.

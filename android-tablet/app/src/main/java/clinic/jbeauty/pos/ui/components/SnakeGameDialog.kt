package clinic.jbeauty.pos.ui.components

import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import clinic.jbeauty.pos.R
import clinic.jbeauty.pos.ui.theme.JBeautyColors
import kotlinx.coroutines.delay
import kotlin.math.abs
import kotlin.random.Random

private enum class SnakeDir { UP, DOWN, LEFT, RIGHT }

private enum class SnakeSpeed(val labelAr: String, val delayMs: Long) {
    SLOW("هادي", 180L),
    NORMAL("عادي", 130L),
    FAST("سريع", 90L),
}

private data class GridPt(val x: Int, val y: Int)

private const val GRID_SIZE = 16
private const val PREF_FILE = "jbeauty_prefs"
private const val PREF_BEST = "jbeauty_snake_best"

private fun oppositeDir(d: SnakeDir): SnakeDir = when (d) {
    SnakeDir.UP -> SnakeDir.DOWN
    SnakeDir.DOWN -> SnakeDir.UP
    SnakeDir.LEFT -> SnakeDir.RIGHT
    SnakeDir.RIGHT -> SnakeDir.LEFT
}

private fun randomFood(occupied: List<GridPt>): GridPt {
    val taken = occupied.toHashSet()
    val free = buildList {
        for (y in 0 until GRID_SIZE) {
            for (x in 0 until GRID_SIZE) {
                val pt = GridPt(x, y)
                if (pt !in taken) add(pt)
            }
        }
    }
    return if (free.isEmpty()) GridPt(0, 0) else free[Random.nextInt(free.size)]
}

@Composable
fun SnakeGameDialog(onDismiss: () -> Unit) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences(PREF_FILE, Context.MODE_PRIVATE) }

    val initialSnake = remember { listOf(GridPt(7, 8), GridPt(6, 8), GridPt(5, 8)) }
    var snake by remember { mutableStateOf(initialSnake) }
    var food by remember { mutableStateOf(randomFood(initialSnake)) }
    var currentDir by remember { mutableStateOf(SnakeDir.RIGHT) }
    val dirQueue = remember { ArrayDeque<SnakeDir>() }
    var speed by remember { mutableStateOf(SnakeSpeed.NORMAL) }
    var paused by remember { mutableStateOf(false) }
    var gameOver by remember { mutableStateOf(false) }
    var score by remember { mutableStateOf(0) }
    var best by remember { mutableStateOf(prefs.getInt(PREF_BEST, 0)) }

    fun enqueueDirection(next: SnakeDir) {
        val lastPlanned = dirQueue.lastOrNull() ?: currentDir
        if (next == lastPlanned || oppositeDir(lastPlanned) == next) return
        if (dirQueue.size < 2) dirQueue.addLast(next)
    }

    fun restart() {
        snake = initialSnake
        food = randomFood(initialSnake)
        currentDir = SnakeDir.RIGHT
        dirQueue.clear()
        score = 0
        gameOver = false
        paused = false
    }

    LaunchedEffect(paused, gameOver, speed) {
        while (!paused && !gameOver) {
            delay(speed.delayMs)
            val nextDir = if (dirQueue.isNotEmpty()) dirQueue.removeFirst() else currentDir
            currentDir = nextDir

            val head = snake.first()
            val nextHead = GridPt(
                x = head.x + when (nextDir) {
                    SnakeDir.RIGHT -> 1
                    SnakeDir.LEFT -> -1
                    else -> 0
                },
                y = head.y + when (nextDir) {
                    SnakeDir.DOWN -> 1
                    SnakeDir.UP -> -1
                    else -> 0
                },
            )

            if (nextHead.x !in 0 until GRID_SIZE || nextHead.y !in 0 until GRID_SIZE) {
                gameOver = true
                continue
            }

            val ate = nextHead == food
            val collisionBody = if (ate) snake else snake.dropLast(1)
            if (nextHead in collisionBody) {
                gameOver = true
                continue
            }

            val updatedSnake = if (ate) listOf(nextHead) + snake else listOf(nextHead) + snake.dropLast(1)
            snake = updatedSnake
            if (ate) {
                food = randomFood(updatedSnake)
                score += 10
                if (score > best) {
                    best = score
                    prefs.edit().putInt(PREF_BEST, best).apply()
                }
            }
        }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .widthIn(max = 380.dp)
                .fillMaxWidth(0.92f),
            shape = RoundedCornerShape(22.dp),
            color = Color(0xFFFFFAFC),
            border = BorderStroke(1.5.dp, JBeautyColors.BorderStrong),
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                // Header
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Image(
                            painter = painterResource(id = R.drawable.jbeauty_logo),
                            contentDescription = "JBEAUTY",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.height(24.dp),
                        )
                        Text(
                            text = "استراحة — لعبة الثعبان",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = JBeautyColors.Plum,
                        )
                    }
                    IconButton(onClick = onDismiss, modifier = Modifier.size(30.dp)) {
                        Icon(Icons.Default.Close, contentDescription = "إغلاق", tint = JBeautyColors.TextSecondary, modifier = Modifier.size(18.dp))
                    }
                }

                // Score + Speed row
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Surface(shape = RoundedCornerShape(10.dp), color = Color.White, border = BorderStroke(1.dp, JBeautyColors.Border)) {
                            Row(modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp), horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text("النقاط", fontSize = 11.sp, color = JBeautyColors.TextSecondary, fontWeight = FontWeight.Bold)
                                Text("$score", fontSize = 13.sp, color = JBeautyColors.BurgundyStart, fontWeight = FontWeight.ExtraBold)
                            }
                        }
                        Surface(shape = RoundedCornerShape(10.dp), color = Color.White, border = BorderStroke(1.dp, JBeautyColors.Border)) {
                            Row(modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.EmojiEvents, contentDescription = null, tint = JBeautyColors.WarmGoldText, modifier = Modifier.size(13.dp))
                                Text("$best", fontSize = 13.sp, color = JBeautyColors.WarmGoldText, fontWeight = FontWeight.ExtraBold)
                            }
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        SnakeSpeed.entries.forEach { sp ->
                            val selected = speed == sp
                            Surface(
                                onClick = { speed = sp },
                                shape = RoundedCornerShape(8.dp),
                                color = if (selected) JBeautyColors.BurgundyStart else JBeautyColors.PeonySoft,
                            ) {
                                Text(
                                    text = sp.labelAr,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (selected) Color.White else JBeautyColors.Plum,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                                )
                            }
                        }
                    }
                }

                // LTR Board + Touch Drag Gesture
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                    var dragAccX by remember { mutableStateOf(0f) }
                    var dragAccY by remember { mutableStateOf(0f) }
                    var swipeConsumed by remember { mutableStateOf(false) }

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .aspectRatio(1f)
                            .clip(RoundedCornerShape(16.dp))
                            .background(Color(0xFFFDF4F7))
                            .pointerInput(Unit) {
                                detectDragGestures(
                                    onDragStart = {
                                        dragAccX = 0f
                                        dragAccY = 0f
                                        swipeConsumed = false
                                    },
                                    onDrag = { change, dragAmount ->
                                        change.consume()
                                        if (swipeConsumed) return@detectDragGestures
                                        dragAccX += dragAmount.x
                                        dragAccY += dragAmount.y
                                        if (abs(dragAccX) > 22f || abs(dragAccY) > 22f) {
                                            swipeConsumed = true
                                            if (abs(dragAccX) > abs(dragAccY)) {
                                                enqueueDirection(if (dragAccX > 0) SnakeDir.RIGHT else SnakeDir.LEFT)
                                            } else {
                                                enqueueDirection(if (dragAccY > 0) SnakeDir.DOWN else SnakeDir.UP)
                                            }
                                        }
                                    },
                                )
                            },
                    ) {
                        Canvas(modifier = Modifier.fillMaxSize().padding(5.dp)) {
                            val cellW = size.width / GRID_SIZE
                            val cellH = size.height / GRID_SIZE
                            val gap = 1.6.dp.toPx()

                            // Soft subtle cells
                            for (y in 0 until GRID_SIZE) {
                                for (x in 0 until GRID_SIZE) {
                                    drawRoundRect(
                                        color = Color.White.copy(alpha = 0.62f),
                                        topLeft = Offset(x * cellW + gap / 2, y * cellH + gap / 2),
                                        size = Size(cellW - gap, cellH - gap),
                                        cornerRadius = CornerRadius(4.dp.toPx()),
                                    )
                                }
                            }

                            // Food pearl
                            val foodCenter = Offset((food.x + 0.5f) * cellW, (food.y + 0.5f) * cellH)
                            drawCircle(
                                brush = Brush.radialGradient(
                                    colors = listOf(Color(0xFFF4C9D6), Color(0xFFB87C4C), Color(0xFF7D1234)),
                                    center = foodCenter - Offset(cellW * 0.12f, cellH * 0.12f),
                                    radius = cellW * 0.45f,
                                ),
                                radius = cellW * 0.38f,
                                center = foodCenter,
                            )

                            // Snake body & head
                            snake.forEachIndexed { idx, seg ->
                                val isHead = idx == 0
                                val segColor = when {
                                    isHead -> JBeautyColors.BurgundyStart
                                    idx < snake.size / 2 -> JBeautyColors.BurgundyEnd
                                    else -> Color(0xFFC96C8B)
                                }
                                drawRoundRect(
                                    color = segColor,
                                    topLeft = Offset(seg.x * cellW + gap / 2, seg.y * cellH + gap / 2),
                                    size = Size(cellW - gap, cellH - gap),
                                    cornerRadius = CornerRadius(if (isHead) 6.dp.toPx() else 5.dp.toPx()),
                                )
                            }
                        }

                        if (gameOver || paused) {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .background(Color(0xFFFDF4F7).copy(alpha = 0.88f)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(
                                        text = if (gameOver) "انتهت الجولة!" else "اللعبة متوقفة مؤقتاً",
                                        fontSize = 16.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = JBeautyColors.BurgundyStart,
                                    )
                                    Text(
                                        text = "النقاط: $score • الأفضل: $best",
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = JBeautyColors.TextSecondary,
                                    )
                                    CompactActionButton(
                                        label = if (gameOver) "العب تاني" else "كمّل لعب",
                                        icon = if (gameOver) Icons.Default.Refresh else Icons.Default.PlayArrow,
                                        containerColor = JBeautyColors.BurgundyStart,
                                        onClick = { if (gameOver) restart() else paused = false },
                                    )
                                }
                            }
                        }
                    }
                }

                // Controls: Compact LTR D-Pad + Pause/Restart actions
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            DpadBtn(Icons.Default.KeyboardArrowUp) { enqueueDirection(SnakeDir.UP) }
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                DpadBtn(Icons.AutoMirrored.Filled.KeyboardArrowLeft) { enqueueDirection(SnakeDir.LEFT) }
                                DpadBtn(Icons.Default.KeyboardArrowDown) { enqueueDirection(SnakeDir.DOWN) }
                                DpadBtn(Icons.AutoMirrored.Filled.KeyboardArrowRight) { enqueueDirection(SnakeDir.RIGHT) }
                            }
                        }
                    }

                    Column(
                        modifier = Modifier.weight(1f).padding(start = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                        horizontalAlignment = Alignment.End,
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            CompactActionButton(
                                label = if (paused) "كمّل" else "إيقاف",
                                icon = if (paused) Icons.Default.PlayArrow else Icons.Default.Pause,
                                outlined = true,
                                enabled = !gameOver,
                                onClick = { paused = !paused },
                            )
                            CompactActionButton(
                                label = "إعادة",
                                icon = Icons.Default.Refresh,
                                outlined = true,
                                onClick = { restart() },
                            )
                        }
                        Text(
                            text = "اسحب على الشاشة أو استخدم الأسهم",
                            fontSize = 11.sp,
                            color = JBeautyColors.TextMuted,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun DpadBtn(icon: androidx.compose.ui.graphics.vector.ImageVector, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(10.dp),
        color = Color.White,
        border = BorderStroke(1.dp, JBeautyColors.BorderStrong),
        modifier = Modifier.size(38.dp),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = JBeautyColors.Plum, modifier = Modifier.size(20.dp))
        }
    }
}

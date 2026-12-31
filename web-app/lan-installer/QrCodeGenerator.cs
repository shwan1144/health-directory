using System;
using System.Collections.Generic;
using System.Drawing;
using System.Text;

namespace ContractManagerLan
{
    /// <summary>
    /// Minimal pure-C# ISO/IEC 18004 QR Code generator (Versions 1-6, Error Correction M, Byte mode).
    /// Supports UTF-8 URLs up to 106 bytes with zero external dependencies.
    /// </summary>
    public static class QrCodeGenerator
    {
        // Version 1..6 parameters for Error Correction Level M (00)
        // [version] => { totalCodewords, ecPerBlock, numBlocksGroup1, dataPerBlockGroup1, numBlocksGroup2, dataPerBlockGroup2 }
        private static readonly int[][] VersionParamsM = new int[][]
        {
            null,
            new int[] { 26,  10, 1, 16, 0, 0 }, // V1: max 14 bytes (16 - 2 header/term)
            new int[] { 44,  16, 1, 28, 0, 0 }, // V2: max 26 bytes
            new int[] { 70,  26, 1, 44, 0, 0 }, // V3: max 42 bytes
            new int[] { 100, 18, 2, 32, 0, 0 }, // V4: max 62 bytes
            new int[] { 134, 24, 2, 43, 0, 0 }, // V5: max 84 bytes
            new int[] { 172, 16, 4, 27, 0, 0 }  // V6: max 106 bytes
        };

        private static readonly int[][] AlignmentCoords = new int[][]
        {
            null,
            new int[0],
            new int[] { 6, 18 },
            new int[] { 6, 22 },
            new int[] { 6, 26 },
            new int[] { 6, 30 },
            new int[] { 6, 34 }
        };

        // Precomputed GF(256) exp/log tables with primitive polynomial 0x11D
        private static readonly byte[] GfExp = new byte[512];
        private static readonly byte[] GfLog = new byte[256];

        static QrCodeGenerator()
        {
            int x = 1;
            for (int i = 0; i < 255; i++)
            {
                GfExp[i] = (byte)x;
                GfLog[x] = (byte)i;
                x <<= 1;
                if ((x & 0x100) != 0) x ^= 0x11D;
            }
            for (int i = 255; i < 512; i++)
            {
                GfExp[i] = GfExp[i - 255];
            }
        }

        private static byte GfMul(byte a, byte b)
        {
            if (a == 0 || b == 0) return 0;
            return GfExp[GfLog[a] + GfLog[b]];
        }

        private static byte[] ComputeRsRemainder(byte[] data, int ecCount)
        {
            // Build generator polynomial of degree ecCount: prod_{i=0..ecCount-1} (x - alpha^i)
            byte[] gen = new byte[ecCount + 1];
            gen[0] = 1;
            for (int i = 0; i < ecCount; i++)
            {
                byte factor = GfExp[i];
                for (int j = i + 1; j >= 1; j--)
                {
                    gen[j] = (byte)(gen[j] ^ GfMul(gen[j - 1], factor));
                }
            }

            byte[] rem = new byte[ecCount];
            for (int i = 0; i < data.Length; i++)
            {
                byte coef = (byte)(data[i] ^ rem[0]);
                Array.Copy(rem, 1, rem, 0, ecCount - 1);
                rem[ecCount - 1] = 0;
                if (coef != 0)
                {
                    for (int j = 0; j < ecCount; j++)
                    {
                        rem[j] = (byte)(rem[j] ^ GfMul(gen[j + 1], coef));
                    }
                }
            }
            return rem;
        }

        public static Bitmap RenderBitmap(string text, int pixelSize)
        {
            bool[,] modules = Encode(text ?? string.Empty);
            int size = modules.GetLength(0);
            int quiet = 3;
            int totalModules = size + quiet * 2;
            int scale = Math.Max(2, pixelSize / totalModules);
            int imgSize = totalModules * scale;

            Bitmap bmp = new Bitmap(imgSize, imgSize);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.Clear(Color.White);
                using (Brush dark = new SolidBrush(Color.FromArgb(15, 23, 42)))
                {
                    for (int y = 0; y < size; y++)
                    {
                        for (int x = 0; x < size; x++)
                        {
                            if (modules[y, x])
                            {
                                g.FillRectangle(dark, (x + quiet) * scale, (y + quiet) * scale, scale, scale);
                            }
                        }
                    }
                }
            }
            return bmp;
        }

        public static bool[,] Encode(string text)
        {
            byte[] payload = Encoding.UTF8.GetBytes(text ?? string.Empty);
            int version = -1;
            for (int v = 1; v <= 6; v++)
            {
                int totalDataBytes = VersionParamsM[v][2] * VersionParamsM[v][3] + VersionParamsM[v][4] * VersionParamsM[v][5];
                // Byte mode needs 4-bit mode + 8-bit length + 8*N bits data
                int neededBytes = (4 + 8 + payload.Length * 8 + 7) / 8;
                if (neededBytes <= totalDataBytes)
                {
                    version = v;
                    break;
                }
            }
            if (version < 0)
            {
                // Fallback: truncate to max Version 6 capacity
                Array.Resize(ref payload, 104);
                version = 6;
            }

            int[] vp = VersionParamsM[version];
            int ecPerBlock = vp[1];
            int numBlocks = vp[2];
            int dataPerBlock = vp[3];
            int totalDataBytesAll = numBlocks * dataPerBlock;

            // Build bit stream
            List<bool> bits = new List<bool>();
            AppendBits(bits, 0x4, 4); // Byte mode
            AppendBits(bits, payload.Length, 8); // 8-bit length for Versions 1..9
            for (int i = 0; i < payload.Length; i++)
            {
                AppendBits(bits, payload[i], 8);
            }

            int maxDataBits = totalDataBytesAll * 8;
            int terminator = Math.Min(4, maxDataBits - bits.Count);
            AppendBits(bits, 0, terminator);
            while (bits.Count % 8 != 0) bits.Add(false);

            byte[] dataCodewords = new byte[totalDataBytesAll];
            int byteIdx = 0;
            for (int i = 0; i < bits.Count; i += 8)
            {
                byte b = 0;
                for (int k = 0; k < 8; k++)
                {
                    b = (byte)((b << 1) | (bits[i + k] ? 1 : 0));
                }
                dataCodewords[byteIdx++] = b;
            }

            byte[] padBytes = new byte[] { 0xEC, 0x11 };
            int padIdx = 0;
            while (byteIdx < totalDataBytesAll)
            {
                dataCodewords[byteIdx++] = padBytes[padIdx % 2];
                padIdx++;
            }

            // Split into blocks & compute RS EC codewords
            byte[][] dataBlocks = new byte[numBlocks][];
            byte[][] ecBlocks = new byte[numBlocks][];
            for (int b = 0; b < numBlocks; b++)
            {
                dataBlocks[b] = new byte[dataPerBlock];
                Array.Copy(dataCodewords, b * dataPerBlock, dataBlocks[b], 0, dataPerBlock);
                ecBlocks[b] = ComputeRsRemainder(dataBlocks[b], ecPerBlock);
            }

            // Interleave codewords
            List<byte> allCodewords = new List<byte>();
            for (int i = 0; i < dataPerBlock; i++)
            {
                for (int b = 0; b < numBlocks; b++) allCodewords.Add(dataBlocks[b][i]);
            }
            for (int i = 0; i < ecPerBlock; i++)
            {
                for (int b = 0; b < numBlocks; b++) allCodewords.Add(ecBlocks[b][i]);
            }

            int size = version * 4 + 17;
            bool[,] modules = new bool[size, size];
            bool[,] isFunc = new bool[size, size];

            DrawFunctionPatterns(modules, isFunc, version, size);
            DrawCodewords(modules, isFunc, allCodewords.ToArray(), size);

            // Evaluate masks 0..7 and choose lowest penalty
            int bestMask = 0;
            int bestPenalty = int.MaxValue;
            for (int mask = 0; mask < 8; mask++)
            {
                ApplyMask(modules, isFunc, mask, size);
                DrawFormatBits(modules, isFunc, mask, size);
                int penalty = ComputePenalty(modules, size);
                if (penalty < bestPenalty)
                {
                    bestPenalty = penalty;
                    bestMask = mask;
                }
                ApplyMask(modules, isFunc, mask, size); // undo
            }

            ApplyMask(modules, isFunc, bestMask, size);
            DrawFormatBits(modules, isFunc, bestMask, size);
            return modules;
        }

        private static void AppendBits(List<bool> bits, int val, int len)
        {
            for (int i = len - 1; i >= 0; i--)
            {
                bits.Add(((val >> i) & 1) != 0);
            }
        }

        private static void SetFunc(bool[,] modules, bool[,] isFunc, int x, int y, bool dark)
        {
            modules[y, x] = dark;
            isFunc[y, x] = true;
        }

        private static void DrawFinder(bool[,] modules, bool[,] isFunc, int cx, int cy, int size)
        {
            for (int dy = -4; dy <= 4; dy++)
            {
                for (int dx = -4; dx <= 4; dx++)
                {
                    int x = cx + dx;
                    int y = cy + dy;
                    if (x < 0 || y < 0 || x >= size || y >= size) continue;
                    int dist = Math.Max(Math.Abs(dx), Math.Abs(dy));
                    bool dark = (dist != 2 && dist != 4);
                    SetFunc(modules, isFunc, x, y, dark);
                }
            }
        }

        private static void DrawAlignment(bool[,] modules, bool[,] isFunc, int cx, int cy)
        {
            for (int dy = -2; dy <= 2; dy++)
            {
                for (int dx = -2; dx <= 2; dx++)
                {
                    int dist = Math.Max(Math.Abs(dx), Math.Abs(dy));
                    SetFunc(modules, isFunc, cx + dx, cy + dy, dist != 1);
                }
            }
        }

        private static void DrawFunctionPatterns(bool[,] modules, bool[,] isFunc, int version, int size)
        {
            // Timing patterns
            for (int i = 0; i < size; i++)
            {
                SetFunc(modules, isFunc, 6, i, i % 2 == 0);
                SetFunc(modules, isFunc, i, 6, i % 2 == 0);
            }

            // 3 finder patterns
            DrawFinder(modules, isFunc, 3, 3, size);
            DrawFinder(modules, isFunc, size - 4, 3, size);
            DrawFinder(modules, isFunc, 3, size - 4, size);

            // Alignment patterns
            int[] coords = AlignmentCoords[version];
            for (int i = 0; i < coords.Length; i++)
            {
                for (int j = 0; j < coords.Length; j++)
                {
                    if ((i == 0 && j == 0) || (i == 0 && j == coords.Length - 1) || (i == coords.Length - 1 && j == 0))
                        continue;
                    DrawAlignment(modules, isFunc, coords[i], coords[j]);
                }
            }

            // Reserve format info areas (filled properly later)
            DrawFormatBits(modules, isFunc, 0, size);
        }

        private static void DrawFormatBits(bool[,] modules, bool[,] isFunc, int mask, int size)
        {
            // EC level M = 00 -> 5-bit data = (0 << 3) | mask
            int data = (0 << 3) | mask;
            int rem = data;
            for (int i = 0; i < 10; i++)
            {
                rem = (rem << 1) ^ (((rem >> 9) & 1) * 0x537);
            }
            int bits = ((data << 10) | rem) ^ 0x5412;

            // First copy around top-left finder
            for (int i = 0; i <= 5; i++) SetFunc(modules, isFunc, 8, i, ((bits >> i) & 1) != 0);
            SetFunc(modules, isFunc, 8, 7, ((bits >> 6) & 1) != 0);
            SetFunc(modules, isFunc, 8, 8, ((bits >> 7) & 1) != 0);
            SetFunc(modules, isFunc, 7, 8, ((bits >> 8) & 1) != 0);
            for (int i = 9; i < 15; i++) SetFunc(modules, isFunc, 14 - i, 8, ((bits >> i) & 1) != 0);

            // Second copy around top-right and bottom-left finders
            for (int i = 0; i < 8; i++) SetFunc(modules, isFunc, size - 1 - i, 8, ((bits >> i) & 1) != 0);
            for (int i = 8; i < 15; i++) SetFunc(modules, isFunc, 8, size - 15 + i, ((bits >> i) & 1) != 0);
            // Fixed dark module
            SetFunc(modules, isFunc, 8, size - 8, true);
        }

        private static void DrawCodewords(bool[,] modules, bool[,] isFunc, byte[] data, int size)
        {
            int bitIdx = 0;
            int totalBits = data.Length * 8;
            for (int right = size - 1; right >= 1; right -= 2)
            {
                if (right == 6) right = 5;
                for (int vert = 0; vert < size; vert++)
                {
                    for (int j = 0; j < 2; j++)
                    {
                        int x = right - j;
                        bool upward = ((right + 1) & 2) == 0;
                        int y = upward ? (size - 1 - vert) : vert;
                        if (!isFunc[y, x] && bitIdx < totalBits)
                        {
                            modules[y, x] = ((data[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) != 0;
                            bitIdx++;
                        }
                    }
                }
            }
        }

        private static void ApplyMask(bool[,] modules, bool[,] isFunc, int mask, int size)
        {
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    if (isFunc[y, x]) continue;
                    bool invert = false;
                    switch (mask)
                    {
                        case 0: invert = (x + y) % 2 == 0; break;
                        case 1: invert = y % 2 == 0; break;
                        case 2: invert = x % 3 == 0; break;
                        case 3: invert = (x + y) % 3 == 0; break;
                        case 4: invert = (x / 3 + y / 2) % 2 == 0; break;
                        case 5: invert = (x * y) % 2 + (x * y) % 3 == 0; break;
                        case 6: invert = ((x * y) % 2 + (x * y) % 3) % 2 == 0; break;
                        case 7: invert = ((x + y) % 2 + (x * y) % 3) % 2 == 0; break;
                    }
                    if (invert) modules[y, x] = !modules[y, x];
                }
            }
        }

        private static int ComputePenalty(bool[,] modules, int size)
        {
            int penalty = 0;
            // Rule 1: adjacent runs >= 5
            for (int y = 0; y < size; y++)
            {
                bool runColor = false;
                int runLen = 0;
                for (int x = 0; x < size; x++)
                {
                    if (modules[y, x] == runColor)
                    {
                        runLen++;
                        if (runLen == 5) penalty += 3;
                        else if (runLen > 5) penalty += 1;
                    }
                    else
                    {
                        runColor = modules[y, x];
                        runLen = 1;
                    }
                }
            }
            for (int x = 0; x < size; x++)
            {
                bool runColor = false;
                int runLen = 0;
                for (int y = 0; y < size; y++)
                {
                    if (modules[y, x] == runColor)
                    {
                        runLen++;
                        if (runLen == 5) penalty += 3;
                        else if (runLen > 5) penalty += 1;
                    }
                    else
                    {
                        runColor = modules[y, x];
                        runLen = 1;
                    }
                }
            }
            // Rule 2: 2x2 blocks
            for (int y = 0; y < size - 1; y++)
            {
                for (int x = 0; x < size - 1; x++)
                {
                    bool c = modules[y, x];
                    if (c == modules[y, x + 1] && c == modules[y + 1, x] && c == modules[y + 1, x + 1])
                        penalty += 3;
                }
            }
            return penalty;
        }
    }
}

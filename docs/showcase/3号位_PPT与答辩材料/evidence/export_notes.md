# Attention Is All You Need

## Logic map

### Research Problem
- Overview
  - Provided proper attribution is provided, Google hereby grants permission to r…
  - Ashish Vaswani∗ Google Brain avaswani@google.com
- Abstract
  - The dominant sequence transduction models are based on complex recurrent or c…
  - The best performing models also connect the encoder and decoder through an at…
- Introduction
  - Recurrent neural networks, long short-term memory \[13\] and gated recurrent \[7…
  - Numerous efforts have since continued to push the boundaries of recurrent lan…

### Motivation & Gap
- Introduction
  - Recurrent neural networks, long short-term memory \[13\] and gated recurrent \[7…
  - Numerous efforts have since continued to push the boundaries of recurrent lan…
- Background
  - The goal of reducing sequential computation also forms the foundation of the…
  - In these models, the number of operations required to relate signals from two…

### Core Method
- 3 Model Architecture
  - Most competitive neural sequence transduction models have an encoder-decoder…
  - Here, the encoder maps an input sequence of symbol representations \(x1, ...,…
  - [Figure 1] The Transformer - model architecture.
- 6.2 Model Variations
  - To evaluate the importance of different components of the Transformer, we var…
  - 5We used values of 2.8, 3.7, 6.0 and 9.5 TFLOPS for K80, K40, M40 and P100, r…
  - [Table 3] Variations on the Transformer architecture. Unl…

### Key Experiments & Results
- Experimental results section not found.

### Limitations
- Conclusion
  - In this work, we presented the Transformer, the first sequence transduction m…
  - For translation tasks, the Transformer can be trained significantly faster th…

### Key Figures, Tables & Equations
- Figure 1 (p.3) · The Transformer - model architecture.
- Figure 2 (p.4) · \(left\) Scaled Dot-Product Attention. \(right\) Mu…
- Eq. \(1\) (p.4) · Equation \(1\)
- Eq. \(2\) (p.5) · Equation \(2\)
- Table 1 (p.6) · Maximum path lengths, per-layer complexity and…
- Eq. \(3\) (p.7) · Equation \(3\)
- Table 2 (p.8) · The Transformer achieves better BLEU scores tha…
- Table 3 (p.9) · Variations on the Transformer architecture. Unl…

## Key takeaways

- The dominant sequence transduction models are based on complex recurrent or convolutional neural networks that include an encoder and a decoder. The best performing models also connect the encoder and decoder through an attention mechanism. We propose a new simple network architecture, the Transformer, based solely on attention mechanisms, dispensing with recurrence and convolutions entirely. Experiments on two machine translation tasks show these models to be superior in quality while being more parallelizable and requiring significantly less time to train. Our model achieves 28.4 BLEU on the WMT 2014 Englishto-German translation task, improving over the existing best results, including ensembles, by over 2 BLEU. On the WMT 2014 English-to-French translation task, our model establishes a new single-model state-of-the-art BLEU score of 41.8 after training for 3.5 days on eight GPUs, a small fraction of the training costs of the best models from the literature. We show that the Transformer generalizes well to other tasks by applying it successfully to English constituency parsing both with large and limited training data.
- ∗Equal contribution. Listing order is random. Jakob proposed replacing RNNs with self-attention and started the effort to evaluate this idea. Ashish, with Illia, designed and implemented the first Transformer models and has been crucially involved in every aspect of this work. Noam proposed scaled dot-product attention, multi-head attention and the parameter-free position representation and became the other person involved in nearly every detail. Niki designed, implemented, tuned and evaluated countless model variants in our original codebase and tensor2tensor. Llion also experimented with novel model variants, was responsible for our initial codebase, and efficient inference and visualizations. Lukasz and Aidan spent countless long days designing various parts of and implementing tensor2tensor, replacing our earlier codebase, greatly improving results and massively accelerating our research. †Work performed while at Google Brain. ‡Work performed while at Google Research.
- 31st Conference on Neural Information Processing Systems (NIPS 2017), Long Beach, CA, USA.

## Figure, table, and equation references

- [Figure 1](http://testserver/static/papers/bdfaa68d8984f0dc02beaca5/assets/fig_1.png) · p. 3 — The Transformer - model architecture.
- [Figure 2](http://testserver/static/papers/bdfaa68d8984f0dc02beaca5/assets/fig_2.png) · p. 4 — (left) Scaled Dot-Product Attention. (right) Multi-Head Attention consists of several attention layers running in parallel.
- [Eq. (1)](http://testserver/static/papers/bdfaa68d8984f0dc02beaca5/assets/eq_1.png) · p. 4 — Equation (1)
- [Eq. (2)](http://testserver/static/papers/bdfaa68d8984f0dc02beaca5/assets/eq_2.png) · p. 5 — Equation (2)
- [Table 1](http://testserver/static/papers/bdfaa68d8984f0dc02beaca5/assets/table_1.png) · p. 6 — Maximum path lengths, per-layer complexity and minimum number of sequential operations for different layer types. n is the sequence length, d is the representation dimension, k is the kernel size of convolutions and r the size of the neighborhood in restricted self-attention.
- [Eq. (3)](http://testserver/static/papers/bdfaa68d8984f0dc02beaca5/assets/eq_3.png) · p. 7 — Equation (3)
- [Table 2](http://testserver/static/papers/bdfaa68d8984f0dc02beaca5/assets/table_2.png) · p. 8 — The Transformer achieves better BLEU scores than previous state-of-the-art models on the English-to-German and English-to-French newstest2014 tests at a fraction of the training cost.
- [Table 3](http://testserver/static/papers/bdfaa68d8984f0dc02beaca5/assets/table_3.png) · p. 9 — Variations on the Transformer architecture. Unlisted values are identical to those of the base model. All metrics are on the English-to-German translation development set, newstest2013. Listed perplexities are per-wordpiece, according to our byte-pair encoding, and should not be compared to per-word perplexities.
- [Table 4](http://testserver/static/papers/bdfaa68d8984f0dc02beaca5/assets/table_4.png) · p. 10 — The Transformer generalizes well to English constituency parsing (Results are on Section 23 of WSJ)
- [Figure 3](http://testserver/static/papers/bdfaa68d8984f0dc02beaca5/assets/fig_3.png) · p. 13 — An example of the attention mechanism following long-distance dependencies in the encoder self-attention in layer 5 of 6. Many of the attention heads attend to a distant dependency of the verb ‘making’, completing the phrase ‘making...more difficult’. Attentions here shown only for the word ‘making’. Different colors represent different heads. Best viewed in color.
- [Figure 4](http://testserver/static/papers/bdfaa68d8984f0dc02beaca5/assets/fig_4.png) · p. 14 — Two attention heads, also in layer 5 of 6, apparently involved in anaphora resolution. Top: Full attentions for head 5. Bottom: Isolated attentions from just the word ‘its’ for attention heads 5 and 6. Note that the attentions are very sharp for this word.
- [Figure 5](http://testserver/static/papers/bdfaa68d8984f0dc02beaca5/assets/fig_5.png) · p. 15 — Many of the attention heads exhibit behaviour that seems related to the structure of the sentence. We give two such examples above, from two different heads from the encoder self-attention at layer 5 of 6. The heads clearly learned to perform different tasks.

## Reading notes

金佳圆测试笔记

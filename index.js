const express = require('express');
const cors = require('cors');
require('dotenv').config();
const jwt = require('jsonwebtoken');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const app = express();

const admin = require("firebase-admin");

const port = process.env.PORT || 3000;
// console.log(process.env);



const serviceAccount = require("./smart-deals-firebase-admin-key.json");
admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});


// middleware
app.use(cors());
app.use(express.json());

const logger = (req, res, next) => {
    console.log('logging information');
    next();
}

// middleware for FireBase
const verifyFireBaseToken = async (req, res, next) => {
    // console.log('in the verify middleware', req.headers.authorization)
    const authorization = req.headers.authorization;
    if (!authorization) {
        // do not allow to go
        return res.status(401).send({ message: 'unauthorized access' });
    }
    const token = authorization.split(' ')[1];
    if (!token) {
        return res.status(401).send({ message: 'unauthorized access' })
    }

    // verify id token
    try {
        // const userInfo = await admin.auth().verifyIdToken(token);
        const decoded = await admin.auth().verifyIdToken(token);
        req.token_email = decoded.email;
        // req.token_email = userInfo.email;
        console.log('after token validation', decoded);
        // console.log('after token validation', userInfo);
        next();
    }
    catch (error) {
        console.log('invalid token')
        return res.status(401).send({ message: 'unauthorized access' })
    }
}

// middleware for localstorage
const verifyJWTToken = (req, res, next) => {
    // console.log('in middleware', req.headers)
    const authorization = req.headers.authorization;
    if (!authorization) {
        return res.status(401).send({ message: 'unauthorized access' })
    }
    const token = authorization.split(' ')[1];
    if (!token) {
        return res.status(401).send({ message: 'unauthorized access' })
    }
    jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
        if (err) {
            return res.status(401).send({ message: 'unauthorized access' })
        }
        // put it in the right place
        console.log('after decoded', decoded)
        req.token_email = decoded.email;
        next();
    })
}

// const uri = "mongodb+srv://smartdbUser:ffZf9Q5t8wVr39Fa@cluster0.y6dazfp.mongodb.net/?appName=Cluster0";

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.y6dazfp.mongodb.net/?appName=Cluster0`;


const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    }
});


app.get('/', (req, res) => {
    res.send('Smart server is running')
})

// system : 1 to connect database
async function run() {
    try {
        await client.connect();

        const db = client.db('smart_db');
        const productsCollection = db.collection('products');
        const bidsCollection = db.collection('bids');
        const usersCollection = db.collection('users');

        // jwt related apis
        app.post('/getToken', (req, res) => {
            const loggedUser = req.body;
            const token = jwt.sign(loggedUser, process.env.JWT_SECRET, { expiresIn: '1h' });
            // const token = jwt.sign({ email: 'abc' }, process.env.JWT_SECRET , { expiresIn: '1h' });
            res.send({ token: token });
        })

        // Users APIs
        app.post('/users', async (req, res) => {
            const newUser = req.body;

            const email = req.body.email;
            const query = { email: email }
            const existingUser = await usersCollection.findOne(query);
            if (existingUser) {
                res.send({ message: 'user already exists. do not need to insert again' })
            }
            else {
                const result = await usersCollection.insertOne(newUser);
                res.send(result);
            }
        })


        // http://localhost:3000/products?email=alex.johnson@example.com

        // PRODUCTS APIs
        app.get('/products', async (req, res) => {
            // const projectFields = { title: 1, price_min: 1, price_max: 1, image: 1 };
            // const projectFields = { _id: 0, title: 1 };
            // const cursor = productsCollection.find().sort({ price_min: -1 }).skip(2).limit(2).project(projectFields);

            console.log(req.query);
            const email = req.query.email;
            const query = {}
            if (email) {
                query.email = email;
            }

            const cursor = productsCollection.find(query);
            const result = await cursor.toArray();
            res.send(result);
        });

        app.get('/latest-products', async (req, res) => {
            const cursor = productsCollection.find().sort({ create_at: -1 }).limit(6);
            const result = await cursor.toArray();
            res.send(result);
        })

        app.get('/products/:id', async (req, res) => {
            const id = req.params.id;
            // const query = { _id: new ObjectId(id) };
            const query = { _id: id };
            const result = await productsCollection.findOne(query);
            res.send(result);
        })

        // Create A Product API
        app.post('/products', verifyFireBaseToken, async (req, res) => {
            console.log('headers in the post', req.headers)
            const newProduct = req.body;
            const result = await productsCollection.insertOne(newProduct);
            res.send(result);
        })

        app.patch('/products/:id', async (req, res) => {
            const id = req.params.id;
            const updatedProduct = req.body;
            const query = { _id: new ObjectId(id) };
            const update = {
                $set: {
                    name: updatedProduct.name,
                    price: updatedProduct.price
                }
            }
            const result = await productsCollection.updateOne(query, update);
            res.send(result);
        })

        app.delete('/products/:id', async (req, res) => {
            const id = req.params.id;
            const query = { _id: new ObjectId(id) };
            const result = await productsCollection.deleteOne(query);
            res.send(result);

        })



        // bids related apis
        // bids with JWT token verify
        // app.get('/bids', verifyJWTToken, async (req, res) => {
        //     // console.log('headers', req.headers)
        //     const email = req.query.email;
        //     const query = {}
        //     if (email) {
        //         query.buyer_email = email
        //     }

        //     // verify user have access to see this data
        //     if (email !== req.token_email) {
        //         return res.status(403).send({ message: 'forbidden access' })
        //     }

        //     const cursor = bidsCollection.find(query)
        //     const result = await cursor.toArray()
        //     res.send(result);
        // })

        // http://localhost:3000/bids?email=ella.brooks@example.com

        // bids with firebase token verify

        app.get('/bids', logger, verifyFireBaseToken, async (req, res) => {
            console.log('headers', req)
            // console.log('inside the api', req.headers)

            const email = req.query.email;
            const query = {};

            if (email) {
                if (email !== req.token_email) {
                    return res.status(403).send({ message: 'forbidden access' })
                }
                query.buyer_email = email;
            }

            const cursor = bidsCollection.find(query);
            const result = await cursor.toArray();
            res.send(result);
        })

        // Protected by middleware
        // app.get('/products/bids/:productId', verifyFireBaseToken, async (req, res) => {
        //     const productId = req.params.productId;
        //     const query = { product: productId }
        //     const cursor = bidsCollection.find(query).sort({ bid_price: -1 })
        //     const result = await cursor.toArray();
        //     res.send(result);
        // })

        // UnProtected by middleware
        app.get('/products/bids/:productId', async (req, res) => {
            const productId = req.params.productId;
            const query = { product: productId }
            const cursor = bidsCollection.find(query).sort({ bid_price: -1 })
            const result = await cursor.toArray();
            res.send(result);
        })


        // app.get('/bids', async (req, res) => {

        //     const query = {};
        //     if (query.email) {
        //         query.buyer_email = email;
        //     }

        //     const cursor = bidsCollection.find(query);
        //     const result = await cursor.toArray();
        //     res.send(result);
        // })



        app.post('/bids', async (req, res) => {
            const newBid = req.body;
            const result = await bidsCollection.insertOne(newBid);
            res.send(result);
        })


        app.delete('/bids/:id', async (req, res) => {
            const id = req.params.id;
            const query = { _id: new ObjectId(id) }
            const result = await bidsCollection.deleteOne(query);
            res.send(result);
        })


        await client.db("admin").command({ ping: 1 });
        console.log("Pinged your deployment. You successfully connected to MongoDB!");



    }
    finally {

    }
}

run().catch(console.dir)

app.listen(port, () => {
    console.log(`Smart server is running on port: ${port}`)
})

// system : 2 to connect database
// client.connect()
//     .then(() => {
//         app.listen(port, () => {
//             console.log(`Smart server is running now on port: ${port}`)
//         })
//     })
//     .catch(console.dir)